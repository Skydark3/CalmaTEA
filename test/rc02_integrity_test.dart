import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tea_app/features/activities/execution/activity_execution_router.dart';
import 'package:tea_app/features/auth/presentation/auth_gate.dart';
import 'package:tea_app/features/child/activities/child_activities_screen.dart';
import 'package:tea_app/models/activity_execution_session_model.dart';
import 'package:tea_app/models/activity_model.dart';
import 'package:tea_app/models/child_model.dart';
import 'package:tea_app/models/user_model.dart';
import 'package:tea_app/services/activity_execution_session_service.dart';
import 'package:tea_app/services/child_service.dart';
import 'package:tea_app/services/firestore_service.dart';
import 'package:tea_app/services/therapy_service.dart';

void main() {
  final date = DateTime(2026);
  final patient = ChildModel(
    id: 'patient',
    psychologistId: 'owner',
    fullName: 'Fixture',
    birthDate: date,
    supportLevel: '1',
    createdAt: date,
  );
  final user = UserModel(
    id: 'child-user',
    name: 'Fixture',
    email: 'fixture@example.test',
    role: UserRole.child,
    childId: 'patient',
    createdAt: date,
  );
  final session = ActivityExecutionSessionModel(
    id: 'execution',
    activityId: 'activity',
    therapyId: 'therapy',
    childId: 'patient',
    psychologistId: 'owner',
    childUserId: 'child-user',
    status: ActivityExecutionSessionStatus.inProgress,
    startedAt: date,
  );
  final activity = ActivityModel(
    id: 'activity',
    therapyId: 'therapy',
    childId: 'patient',
    psychologistId: 'owner',
    title: 'Fixture',
    description: '',
    instructions: '',
    type: ActivityType.motor,
    difficulty: 1,
    status: ActivityStatus.assigned,
    createdAt: date,
    configuration: const {
      'version': 1,
      'steps': [
        {'id': 'one', 'instruction': 'Paso'},
      ],
    },
  );

  test('legacy patients default to retained active state', () {
    final map = patient.toMap()..remove('isArchived');
    expect(ChildModel.fromMap(map).isArchived, isFalse);
  });
  test('archive copy and round trip preserve identity and clinical data', () {
    final archived = patient.copyWith(isArchived: true);
    expect(archived.id, patient.id);
    expect(archived.psychologistId, patient.psychologistId);
    expect(archived.createdAt, patient.createdAt);
    expect(archived.fullName, patient.fullName);
    expect(ChildModel.fromMap(archived.toMap()).isArchived, isTrue);
  });
  test('malformed archive state is not silently treated as active', () {
    expect(
      () => ChildModel.fromMap({...patient.toMap(), 'isArchived': 'false'}),
      throwsFormatException,
    );
  });
  test('legacy childId alone is not a verified binding', () {
    expect(user.hasValidChildLink, isTrue);
    expect(user.hasVerifiedChildBinding, isFalse);
  });
  test(
    'verified binding survives model round trip without Firebase imports',
    () {
      final bound = user.copyWith(
        linkedPsychologistId: 'owner',
        linkedChildCreatedAt: date,
      );
      expect(UserModel.fromMap(bound.toMap()).hasVerifiedChildBinding, isTrue);
    },
  );
  test('bad owner or missing generation cannot become a verified binding', () {
    for (final owner in ['', ' ', 'owner/other', ' owner ']) {
      expect(
        user
            .copyWith(linkedPsychologistId: owner, linkedChildCreatedAt: date)
            .hasVerifiedChildBinding,
        isFalse,
      );
    }
    expect(
      user.copyWith(linkedPsychologistId: 'owner').hasVerifiedChildBinding,
      isFalse,
    );
  });
  test('child physical deletion fails before touching Firestore', () async {
    final db = _NoNetwork();
    await expectLater(
      ChildService(firestoreService: FirestoreService(firestore: db))
          .deleteChild('patient', 'owner'),
      throwsStateError,
    );
    expect(db.calls, 0);
  });
  test('therapy physical deletion fails before touching Firestore', () async {
    final db = _NoNetwork();
    await expectLater(
      TherapyService(firestoreService: FirestoreService(firestore: db))
          .deleteTherapy('therapy', 'owner'),
      throwsStateError,
    );
    expect(db.calls, 0);
  });
  testWidgets('legacy child account requests review without role escalation', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: UserProfileResolver(
          uid: 'child-user',
          profileLoader: (_) async => user,
          onSignOut: () async {},
          authenticatedShellBuilder: (_) => const Text('must-not-open'),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Cuenta sin vinculación'), findsOneWidget);
    expect(find.text('must-not-open'), findsNothing);
    expect(find.text('Reintentar'), findsOneWidget);
  });
  testWidgets(
    'pending session can be closed after restart even with no available activities',
    (tester) async {
      var calls = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ChildActivitiesScreen(
              activitiesStream: Stream.value(const []),
              executionRouter: const ActivityExecutionRouter(
                mode: ActivityExecutionMode.persistent,
              ),
              activeSessionStream: Stream.value(session),
              onInterruptSession: (id) async {
                expect(id, session.id);
                calls++;
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cerrar actividad pendiente'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancelar'));
      await tester.pumpAndSettle();
      expect(calls, 0);
      await tester.tap(find.text('Cerrar actividad pendiente'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Interrumpir'));
      await tester.pumpAndSettle();
      expect(calls, 1);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('pending resolution blocks double taps while committing', (
    tester,
  ) async {
    var calls = 0;
    final completed = Completer<void>();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ChildActivitiesScreen(
            activitiesStream: Stream.value(const []),
            executionRouter: const ActivityExecutionRouter(
              mode: ActivityExecutionMode.persistent,
            ),
            activeSessionStream: Stream.value(session),
            onInterruptSession: (_) {
              calls++;
              return completed.future;
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cerrar actividad pendiente'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Interrumpir'));
    await tester.pump();
    expect(calls, 1);
    final pendingButton = find.ancestor(
      of: find.byType(LinearProgressIndicator),
      matching: find.byType(TextButton),
    );
    expect(tester.widget<TextButton>(pendingButton).onPressed, isNull);
    await tester.tap(pendingButton);
    expect(calls, 1);
    completed.complete();
    await tester.pumpAndSettle();
  });
  testWidgets(
    'Preview authorizes freshly but never resolves a persistent session',
    (tester) async {
      var opened = 0, reads = 0;
      final forbidden = _ForbiddenCoordinator();
      final stream = StreamController<ActivityExecutionSessionModel?>(
        onListen: () => fail('Preview must not subscribe to sessions'),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ChildActivitiesScreen(
              activitiesStream: Stream.value([activity]),
              sessionCoordinator: forbidden,
              activeSessionStream: stream.stream,
              onInterruptSession: (_) async =>
                  fail('Preview must not interrupt'),
              authorizePreview: (_) async {
                reads++;
                return activity;
              },
              executionRouter: ActivityExecutionRouter(
                mode: ActivityExecutionMode.preview,
                handlers: {
                  ActivityType.motor: (_, _, _) async {
                    opened++;
                  },
                },
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Probar actividad'));
      await tester.pumpAndSettle();
      expect(reads, 1);
      expect(opened, 1);
      expect(forbidden.calls, 0);
      await tester.pumpWidget(const SizedBox.shrink());
      unawaited(stream.close());
    },
  );
  testWidgets(
    'Preview denies a stale activity when server authorization fails',
    (tester) async {
      var opened = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ChildActivitiesScreen(
              activitiesStream: Stream.value([activity]),
              authorizePreview: (_) async => throw StateError('unavailable'),
              executionRouter: ActivityExecutionRouter(
                mode: ActivityExecutionMode.preview,
                handlers: {
                  ActivityType.motor: (_, _, _) async {
                    opened++;
                  },
                },
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Probar actividad'));
      await tester.pumpAndSettle();
      expect(opened, 0);
      expect(find.text('No pudimos preparar esta actividad.'), findsOneWidget);
    },
  );
}

class _NoNetwork extends Fake implements FirebaseFirestore {
  int calls = 0;
  @override
  CollectionReference<Map<String, dynamic>> collection(String path) {
    calls++;
    throw StateError('Unexpected Firestore access');
  }
}

class _ForbiddenCoordinator implements ActiveExecutionSessionCoordinator {
  int calls = 0;
  @override
  Future<String> startSession({required String activityId}) async {
    calls++;
    throw StateError('Forbidden');
  }

  @override
  Future<void> interruptSession(String sessionId) async {
    calls++;
    throw StateError('Forbidden');
  }
}
