import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

import '../core/constants/firestore_collections.dart';
import '../models/activity_model.dart';
import '../models/user_model.dart';

/// Servicio de solo lectura para las actividades visibles por una cuenta child.
class ChildActivityService {
  final FirebaseAuth _auth;
  final FirebaseFirestore _firestore;

  ChildActivityService({FirebaseAuth? auth, FirebaseFirestore? firestore})
    : _auth = auth ?? FirebaseAuth.instance,
      _firestore = firestore ?? FirebaseFirestore.instance;

  Stream<List<ActivityModel>> watchAvailableActivities() async* {
    final uid = _auth.currentUser?.uid;
    if (uid == null) {
      throw StateError('No hay una sesión autenticada disponible.');
    }

    final profile = await _firestore
        .collection(FirestoreCollections.users)
        .doc(uid)
        .get();
    final data = profile.data();
    final role = UserRole.fromString(data?['role'] as String?);
    final childId = (data?['childId'] as String?)?.trim();
    final boundOwner = data?['linkedPsychologistId'];
    final boundCreation = data?['linkedChildCreatedAt'];

    if (!profile.exists ||
        role != UserRole.child ||
        childId == null ||
        childId.isEmpty ||
        childId.contains('/') ||
        boundOwner is! String ||
        boundOwner.isEmpty ||
        boundOwner.contains('/') ||
        boundCreation is! Timestamp) {
      throw StateError('La cuenta no tiene un vínculo infantil válido.');
    }

    yield* _watchTherapyScopes(childId, boundOwner);
  }

  /// Each query includes the exact therapy scope required by Firestore Rules.
  /// Scopes contain no names, notes or other clinical data and grant no access.
  Stream<List<ActivityModel>> _watchTherapyScopes(
    String childId,
    String owner,
  ) {
    late final StreamController<List<ActivityModel>> output;
    StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? scopes;
    final subscriptions =
        <StreamSubscription<QuerySnapshot<Map<String, dynamic>>>>[];
    var generation = 0;
    var disposed = false;
    output = StreamController<List<ActivityModel>>(
      onListen: () {
        scopes = _firestore
            .collection(FirestoreCollections.children)
            .doc(childId)
            .collection('therapyAccess')
            .where('isActive', isEqualTo: true)
            .snapshots()
            .listen(
              (snapshot) async {
                final current = ++generation;
                final previous = List.of(subscriptions);
                subscriptions.clear();
                await Future.wait(
                  previous.map((subscription) => subscription.cancel()),
                );
                if (disposed || current != generation) return;
                final latest = <String, List<ActivityModel>>{};
                if (snapshot.docs.isEmpty) {
                  output.add(const []);
                  return;
                }
                for (final scope in snapshot.docs) {
                  final data = scope.data();
                  if (data['childId'] != childId ||
                      data['psychologistId'] != owner ||
                      data['therapyId'] != scope.id) {
                    output.addError(
                      StateError(
                        'El acceso necesita una revisión profesional.',
                      ),
                    );
                    return;
                  }
                  final query = _firestore
                      .collection(FirestoreCollections.activities)
                      .where('childId', isEqualTo: childId)
                      .where('psychologistId', isEqualTo: owner)
                      .where('therapyId', isEqualTo: scope.id)
                      .where('status', whereIn: ['assigned', 'inProgress']);
                  subscriptions.add(
                    query.snapshots().listen(
                      (activities) {
                        if (disposed || current != generation) return;
                        try {
                          latest[scope.id] = activities.docs
                              .map(_activityFromDocument)
                              .toList();
                          if (latest.length != snapshot.docs.length) return;
                          final items =
                              latest.values.expand((items) => items).toList()
                                ..sort(
                                  (a, b) => b.createdAt.compareTo(a.createdAt),
                                );
                          output.add(items);
                        } catch (error, stack) {
                          output.addError(error, stack);
                        }
                      },
                      onError: (Object error, StackTrace stack) {
                        if (!disposed && current == generation)
                          output.addError(error, stack);
                      },
                    ),
                  );
                }
              },
              onError: (Object error, StackTrace stack) {
                if (!disposed) output.addError(error, stack);
              },
            );
      },
      onCancel: () async {
        disposed = true;
        generation++;
        await scopes?.cancel();
        await Future.wait(
          subscriptions.map((subscription) => subscription.cancel()),
        );
      },
    );
    return output.stream;
  }

  /// Read-only fresh authorization before opening an ephemeral Preview.
  Future<ActivityModel> getAvailableActivity(String activityId) async {
    if (_auth.currentUser == null ||
        activityId.isEmpty ||
        activityId.contains('/')) {
      throw StateError('No hay una actividad autorizada disponible.');
    }
    final document = await _firestore
        .collection(FirestoreCollections.activities)
        .doc(activityId)
        .get(const GetOptions(source: Source.server));
    if (!document.exists)
      throw StateError('La actividad ya no está disponible.');
    return _activityFromDocument(document);
  }

  ActivityModel _activityFromDocument(
    DocumentSnapshot<Map<String, dynamic>> document,
  ) {
    final data = Map<String, dynamic>.from(document.data()!);
    final createdAt = _dateTimeFromFirestore(data['createdAt']);
    if (createdAt == null) {
      throw StateError('La actividad no tiene una fecha válida.');
    }
    data['createdAt'] = createdAt.toIso8601String();

    final updatedAt = _dateTimeFromFirestore(data['updatedAt']);
    data['updatedAt'] = updatedAt?.toIso8601String();

    return ActivityModel.fromMap(data, id: document.id);
  }

  DateTime? _dateTimeFromFirestore(Object? value) {
    if (value is Timestamp) return value.toDate();
    if (value is DateTime) return value;
    if (value is String) return DateTime.tryParse(value);
    return null;
  }
}
