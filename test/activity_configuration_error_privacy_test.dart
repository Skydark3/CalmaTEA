import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tea_app/models/activity_model.dart';
import 'package:tea_app/services/activity_service.dart';
import 'package:tea_app/services/firestore_service.dart';

void main() {
  const privateText = 'PRIVATE_CONFIG_CANARY_NOT_FOR_LOGS';
  for (final type in ActivityType.values) {
    for (final malformed in [false, true]) {
      test(
        '${type.name}: error de configuración ${malformed ? 'malformada' : 'inválida'} no expone contenido',
        () async {
          final db = _NoNetworkFirestore();
          final activity = ActivityModel(
            id: 'local-activity',
            childId: 'local-child',
            therapyId: 'local-therapy',
            psychologistId: 'local-professional',
            title: 'Fixture local',
            description: '',
            type: type,
            difficulty: 1,
            instructions: '',
            configuration: {
              'version': malformed ? privateText : 999,
              'privateContent': privateText,
            },
            status: ActivityStatus.assigned,
            createdAt: DateTime(2026, 1, 1),
          );
          final service = ActivityService(
            firestoreService: FirestoreService(firestore: db),
          );
          Object? failure;
          try {
            await service.createActivity(activity);
          } catch (error) {
            failure = error;
          }
          expect(failure, isArgumentError);
          expect(failure.toString(), isNot(contains(privateText)));
          expect((failure as ArgumentError).invalidValue, isNull);
          expect(db.accesses, 0);
        },
      );
    }
  }
}

class _NoNetworkFirestore extends Fake implements FirebaseFirestore {
  int accesses = 0;
  @override
  CollectionReference<Map<String, dynamic>> collection(String path) {
    accesses++;
    throw StateError('La validación debe ocurrir antes de Firestore');
  }
}
