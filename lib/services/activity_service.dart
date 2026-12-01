import 'package:cloud_firestore/cloud_firestore.dart';

import '../features/activities/config/activity_configuration_factory.dart';
import '../features/activities/config/models/activity_configurations.dart';
import '../models/activity_model.dart';
import 'firestore_service.dart';

/// Encapsula las operaciones de Firestore relacionadas con actividades.
class ActivityService {
  final FirestoreService _firestoreService;

  ActivityService({FirestoreService? firestoreService})
    : _firestoreService = firestoreService ?? FirestoreService();

  CollectionReference<Map<String, dynamic>> get _activities =>
      _firestoreService.activitiesCollection;

  String createActivityId() => _activities.doc().id;

  Future<String> createActivity(ActivityModel activity) async {
    _ensureValidConfiguration(activity);
    await _ensureOwnedTherapy(
      activity.therapyId,
      activity.psychologistId,
      activity.childId,
    );

    final requestedId = activity.id.trim();
    final document = requestedId.isEmpty
        ? _activities.doc()
        : _activities.doc(requestedId);
    await document.set({
      'therapyId': activity.therapyId,
      'childId': activity.childId,
      'psychologistId': activity.psychologistId,
      'title': activity.title,
      'description': activity.description,
      'type': activity.type.name,
      'difficulty': activity.difficulty,
      'instructions': activity.instructions,
      'configuration': activity.configuration,
      'status': activity.status.name,
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    });

    return document.id;
  }

  void _ensureValidConfiguration(ActivityModel activity) {
    try {
      final configuration = ActivityConfigurationFactory.fromMap(
        activity.type,
        activity.configuration,
      );
      if (configuration == null || !configuration.isValid) {
        throw ArgumentError(
          'La actividad debe tener una configuracion valida antes de asignarse.',
        );
      }
    } on ArgumentError {
      rethrow;
    } catch (error) {
      // Los formularios pueden registrar esta excepción. No incluir el mapa
      // clínico ni el texto de la excepción original en los logs.
      throw ArgumentError(
        'La configuracion no corresponde al tipo ${activity.type.name}.',
      );
    }
  }

  Future<List<ActivityModel>> getActivitiesByTherapy(
    String therapyId,
    String psychologistId,
  ) async {
    final snapshot = await _activitiesByTherapy(
      therapyId,
      psychologistId,
    ).get();
    return _sortedActivities(snapshot.docs.map(_activityFromDocument).toList());
  }

  Stream<List<ActivityModel>> watchActivitiesByTherapy(
    String therapyId,
    String psychologistId,
  ) {
    return _activitiesByTherapy(therapyId, psychologistId).snapshots().map(
      (snapshot) =>
          _sortedActivities(snapshot.docs.map(_activityFromDocument).toList()),
    );
  }

  Stream<int> watchPendingActivitiesCountByPsychologist(String psychologistId) {
    return _activities
        .where('psychologistId', isEqualTo: psychologistId)
        .where(
          'status',
          whereIn: [
            ActivityStatus.assigned.name,
            ActivityStatus.inProgress.name,
          ],
        )
        .snapshots()
        .map((snapshot) => snapshot.docs.length);
  }

  Future<ActivityModel?> getActivityById(
    String activityId,
    String psychologistId,
  ) async {
    final snapshot = await _activityQuery(
      activityId,
      psychologistId,
    ).limit(1).get();
    if (snapshot.docs.isEmpty) return null;
    return _activityFromDocument(snapshot.docs.first);
  }

  Future<void> updateActivity(ActivityModel activity) async {
    final document = await _ownedActivityDocument(
      activity.id,
      activity.psychologistId,
    );
    if (document.data()['type'] != activity.type.name) {
      throw StateError('El tipo de una actividad asignada no puede cambiarse.');
    }

    await document.reference.update({
      'title': activity.title,
      'description': activity.description,
      'difficulty': activity.difficulty,
      'instructions': activity.instructions,
      'configuration': activity.configuration,
      'status': activity.status.name,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Completa exclusivamente la configuración de una Motor asignada y vacía.
  ///
  /// Cada intento vuelve a validar el documento leído por la transacción.
  /// No altera metadatos, no crea documentos y rechaza una segunda aplicación,
  /// incluso si la configuración guardada coincide con la solicitada.
  /// Las reglas Firestore siguen siendo la autoridad de autenticación/acceso.
  Future<void> configureUnconfiguredAssignedMotorActivity({
    required String activityId,
    required String psychologistId,
    required String childId,
    required String therapyId,
    required MotorActivityConfig configuration,
  }) async {
    for (final entry in {
      'activityId': activityId,
      'psychologistId': psychologistId,
      'childId': childId,
      'therapyId': therapyId,
    }.entries) {
      if (entry.value.isEmpty ||
          entry.value.trim() != entry.value ||
          entry.value.contains('/')) {
        throw ArgumentError('Identificador inválido: ${entry.key}.');
      }
    }

    // Copia defensiva: la lista del llamador no puede cambiar durante un await.
    final validated = MotorActivityConfig.fromMap(configuration.toMap());
    if (!validated.isValid) {
      throw ArgumentError('La configuración Motor no es válida.');
    }
    final newConfiguration = validated.toMap();
    final reference = _activities.doc(activityId);

    await _firestoreService.instance.runTransaction<void>((transaction) async {
      final snapshot = await transaction.get(reference);
      final data = snapshot.data();
      if (!snapshot.exists || data == null || snapshot.id != activityId) {
        throw StateError('La actividad esperada no existe.');
      }
      if (data['psychologistId'] != psychologistId ||
          data['childId'] != childId ||
          data['therapyId'] != therapyId ||
          data['type'] != ActivityType.motor.name ||
          data['status'] != ActivityStatus.assigned.name) {
        throw StateError(
          'La actividad ya no cumple las condiciones esperadas.',
        );
      }
      final currentConfiguration = data['configuration'];
      if (currentConfiguration is! Map || currentConfiguration.isNotEmpty) {
        throw StateError('La configuración ya no es un mapa vacío.');
      }
      transaction.update(reference, {'configuration': newConfiguration});
    });
  }

  /// Conserva la firma por compatibilidad, pero nunca borra documentos.
  /// Para retirar una actividad, usar updateActivity con status cancelled.
  Future<void> deleteActivity(String activityId, String psychologistId) async {
    await _ownedActivityDocument(activityId, psychologistId);
    throw StateError(
      'Las actividades no se eliminan. Usa el estado Cancelada para retirarlas.',
    );
  }

  Query<Map<String, dynamic>> _activitiesByTherapy(
    String therapyId,
    String psychologistId,
  ) {
    return _activities
        .where('therapyId', isEqualTo: therapyId)
        .where('psychologistId', isEqualTo: psychologistId);
  }

  Query<Map<String, dynamic>> _activityQuery(
    String activityId,
    String psychologistId,
  ) {
    return _activities
        .where('psychologistId', isEqualTo: psychologistId)
        .where(FieldPath.documentId, isEqualTo: activityId);
  }

  Future<QueryDocumentSnapshot<Map<String, dynamic>>> _ownedActivityDocument(
    String activityId,
    String psychologistId,
  ) async {
    final snapshot = await _activityQuery(
      activityId,
      psychologistId,
    ).limit(1).get();
    if (snapshot.docs.isEmpty) {
      throw StateError('Actividad no encontrada para el psicologo indicado.');
    }
    return snapshot.docs.first;
  }

  Future<void> _ensureOwnedTherapy(
    String therapyId,
    String psychologistId,
    String childId,
  ) async {
    final document = await _firestoreService.therapiesCollection
        .doc(therapyId)
        .get();
    final data = document.data();

    if (!document.exists ||
        data == null ||
        data['psychologistId'] != psychologistId ||
        data['childId'] != childId) {
      throw StateError(
        'Terapia no encontrada para el psicologo y paciente indicados.',
      );
    }
    if (data['status'] != 'active') {
      throw StateError(
        'La terapia debe estar activa para asignar actividades.',
      );
    }
    final patient = await _firestoreService.childrenCollection
        .doc(childId)
        .get();
    if (!patient.exists ||
        patient.data()?['psychologistId'] != psychologistId ||
        patient.data()?['isArchived'] == true) {
      throw StateError(
        'El paciente no está disponible para nuevas actividades.',
      );
    }
  }

  ActivityModel _activityFromDocument(
    QueryDocumentSnapshot<Map<String, dynamic>> document,
  ) {
    final data = Map<String, dynamic>.from(document.data());
    final createdAt = _nullableDateTimeFromFirestore(data['createdAt']);
    if (createdAt == null && !document.metadata.hasPendingWrites) {
      throw StateError('Fecha de actividad ausente o invalida en Firestore.');
    }
    data['createdAt'] = (createdAt ?? DateTime.now()).toIso8601String();

    final updatedAt = _nullableDateTimeFromFirestore(data['updatedAt']);
    data['updatedAt'] = updatedAt?.toIso8601String();

    return ActivityModel.fromMap(data, id: document.id);
  }

  DateTime? _nullableDateTimeFromFirestore(Object? value) {
    if (value is Timestamp) return value.toDate();
    if (value is DateTime) return value;
    if (value is String) return DateTime.tryParse(value);
    return null;
  }

  List<ActivityModel> _sortedActivities(List<ActivityModel> activities) {
    activities.sort(
      (first, second) => second.createdAt.compareTo(first.createdAt),
    );
    return activities;
  }
}
