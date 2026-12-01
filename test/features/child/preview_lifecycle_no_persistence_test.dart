import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:tea_app/features/activities/config/models/activity_configurations.dart';
import 'package:tea_app/features/child/activities/child_activities_screen.dart';
import 'package:tea_app/features/child/activities/execution/activity_preview_persistence.dart';
import 'package:tea_app/features/child/activities/execution/emotion_execution_screen.dart';
import 'package:tea_app/features/child/activities/execution/matching_execution_screen.dart';
import 'package:tea_app/features/child/activities/execution/motor_execution_screen.dart';
import 'package:tea_app/features/child/activities/execution/tracing_execution_screen.dart';
import 'package:tea_app/features/child/child_shell.dart';
import 'package:tea_app/models/activity_model.dart';
import 'package:tea_app/services/activity_execution_session_service.dart';

// These fixtures remain in memory. No Firebase app, emulator or production
// credentials are configured. Exercise the actual Preview router/adapters,
// rather than injecting fake persistence directly into the execution screens.
void main() {
  for (final type in [
    ActivityType.tracing,
    ActivityType.emotion,
    ActivityType.matching,
    ActivityType.motor,
  ]) {
    testWidgets('${type.name}: Preview completes, repeats and exits locally', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(430, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final activity = _activity(type);
      final before = jsonDecode(jsonEncode(activity.toMap()));
      final coordinator = _ForbiddenCoordinator();
      expect(Firebase.apps, isEmpty);
      await tester.pumpWidget(_subject(activity, coordinator));
      await tester.pumpAndSettle();

      await _tap(tester, 'Probar actividad');
      final adapter = _previewAdapter(tester, type);
      await _complete(tester, type);
      expect(find.textContaining('Tu resultado fue guardado'), findsNothing);
      await _tap(
        tester,
        type == ActivityType.motor ? 'Repetir guía' : 'Repetir',
      );
      expect(_previewAdapter(tester, type), same(adapter));

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Salir de la actividad'), findsOneWidget);
      await _tap(tester, 'Continuar aquí');
      expect(_previewAdapter(tester, type), same(adapter));
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await _tap(tester, 'Salir');
      expect(find.text('Mis actividades'), findsOneWidget);

      // Reopening must also use a fresh ephemeral adapter, not a Firebase
      // persistence fallback after the previous route was disposed.
      await _tap(tester, 'Probar actividad');
      expect(_previewAdapter(tester, type), isNot(same(adapter)));
      await _complete(tester, type);
      await _tap(tester, 'Volver a mis actividades');
      expect(find.text('Mis actividades'), findsOneWidget);
      expect(coordinator.calls, 0);
      expect(activity.toMap(), before);
      expect(Firebase.apps, isEmpty);
      expect(tester.takeException(), isNull);
    });

    testWidgets('${type.name}: Preview disposal and button exit stay local', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(430, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final coordinator = _ForbiddenCoordinator();
      final activity = _activity(type);
      await tester.pumpWidget(_subject(activity, coordinator));
      await tester.pumpAndSettle();
      await _tap(tester, 'Probar actividad');
      _previewAdapter(tester, type);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(_subject(activity, coordinator));
      await tester.pumpAndSettle();
      await _tap(tester, 'Probar actividad');
      _previewAdapter(tester, type);
      await _tap(
        tester,
        type == ActivityType.motor ? 'Volver a mis actividades' : 'Volver',
      );
      await _tap(tester, 'Salir');
      expect(find.text('Mis actividades'), findsOneWidget);
      expect(coordinator.calls, 0);
      expect(Firebase.apps, isEmpty);
      expect(tester.takeException(), isNull);
    });
  }
}

Widget _subject(ActivityModel activity, _ForbiddenCoordinator coordinator) {
  return MaterialApp(
    home: Scaffold(
      body: ChildActivitiesScreen(
        activitiesStream: Stream.value([activity]),
        sessionCoordinator: coordinator,
        executionRouter: buildChildActivityExecutionRouter(
          persistentExecutionEnabled: false,
          previewEnabled: true,
        ),
      ),
    ),
  );
}

Object _previewAdapter(WidgetTester tester, ActivityType type) {
  final (adapter, previewMode) = switch (type) {
    ActivityType.tracing => (
      tester
          .widget<TracingExecutionScreen>(find.byType(TracingExecutionScreen))
          .persistence,
      tester
          .widget<TracingExecutionScreen>(find.byType(TracingExecutionScreen))
          .previewMode,
    ),
    ActivityType.emotion => (
      tester
          .widget<EmotionExecutionScreen>(find.byType(EmotionExecutionScreen))
          .persistence,
      tester
          .widget<EmotionExecutionScreen>(find.byType(EmotionExecutionScreen))
          .previewMode,
    ),
    ActivityType.matching => (
      tester
          .widget<MatchingExecutionScreen>(find.byType(MatchingExecutionScreen))
          .persistence,
      tester
          .widget<MatchingExecutionScreen>(find.byType(MatchingExecutionScreen))
          .previewMode,
    ),
    ActivityType.motor => (
      tester
          .widget<MotorExecutionScreen>(find.byType(MotorExecutionScreen))
          .persistence,
      tester
          .widget<MotorExecutionScreen>(find.byType(MotorExecutionScreen))
          .previewMode,
    ),
    _ => throw StateError('Not covered by this audit'),
  };
  expect(previewMode, isTrue);
  expect(adapter, switch (type) {
    ActivityType.tracing => isA<TracingPreviewPersistence>(),
    ActivityType.emotion => isA<EmotionPreviewPersistence>(),
    ActivityType.matching => isA<MatchingPreviewPersistence>(),
    ActivityType.motor => isA<MotorPreviewPersistence>(),
    _ => throw StateError('Not covered by this audit'),
  });
  return adapter!;
}

Future<void> _tap(WidgetTester tester, String label) async {
  final finder = find.text(label);
  expect(finder, findsOneWidget);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _complete(WidgetTester tester, ActivityType type) async {
  switch (type) {
    case ActivityType.tracing:
      final canvas = find.byKey(const ValueKey('tracing-canvas'));
      await tester.ensureVisible(canvas);
      await tester.pumpAndSettle();
      await tester.dragFrom(tester.getCenter(canvas), const Offset(40, 0));
      await tester.pumpAndSettle();
      await _tap(tester, 'Terminar práctica');
    case ActivityType.emotion:
      await tester.enterText(
        find.byType(TextField),
        'respuesta local de prueba',
      );
      await _tap(tester, 'Revisar respuesta');
      await _tap(tester, 'Finalizar');
    case ActivityType.matching:
      await _tap(tester, 'Elemento local');
      await _tap(tester, 'Respuesta local');
    case ActivityType.motor:
      await _tap(tester, 'Finalizar guía');
    default:
      throw StateError('Not covered by this audit');
  }
  expect(
    find.text(type == ActivityType.motor ? 'Repetir guía' : 'Repetir'),
    findsOneWidget,
  );
}

ActivityModel _activity(ActivityType type) {
  final configuration = switch (type) {
    ActivityType.tracing => const TracingActivityConfig(
      pattern: 'Letra',
      value: 'A',
    ).toMap(),
    ActivityType.emotion => const EmotionActivityConfig(
      options: [
        EmotionOptionConfig(
          id: 'option',
          label: 'Calma',
          prompt: 'Pregunta local',
          expectedValue: 'calma',
        ),
      ],
    ).toMap(),
    ActivityType.matching => const MatchingActivityConfig(
      pairs: [
        MatchingPairConfig(
          id: 'pair',
          left: 'Elemento local',
          right: 'Respuesta local',
        ),
      ],
    ).toMap(),
    ActivityType.motor => const MotorActivityConfig(
      steps: [MotorStepConfig(id: 'step', instruction: 'Paso local')],
    ).toMap(),
    _ => throw StateError('Not covered by this audit'),
  };
  return ActivityModel(
    id: 'local-preview-${type.name}',
    therapyId: 'local-therapy',
    childId: 'local-child',
    psychologistId: 'local-psychologist',
    title: 'Práctica local',
    description: '',
    type: type,
    difficulty: 1,
    instructions: '',
    configuration: configuration,
    status: ActivityStatus.assigned,
    createdAt: DateTime(2026, 1, 1),
  );
}

class _ForbiddenCoordinator implements ActiveExecutionSessionCoordinator {
  int calls = 0;

  @override
  Future<String> startSession({required String activityId}) async {
    calls++;
    throw StateError('Preview must not acquire a persistent lock');
  }

  @override
  Future<void> interruptSession(String sessionId) async {
    calls++;
    throw StateError('Preview must not release a persistent lock');
  }
}
