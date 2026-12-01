import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:tea_app/features/activities/config/activity_configuration_factory.dart';
import 'package:tea_app/features/activities/config/drag_drop_configuration_utils.dart';
import 'package:tea_app/features/activities/config/models/activity_configurations.dart';
import 'package:tea_app/features/activities/config/pictogram_configuration_utils.dart';
import 'package:tea_app/features/activities/execution/activity_execution_router.dart';
import 'package:tea_app/features/child/activities/execution/activity_preview_router.dart';
import 'package:tea_app/models/activity_model.dart';

void main() {
  final proposal = jsonDecode(
    File('tools/phase10-pending-preview-drafts/activities.json')
        .readAsStringSync(),
  ) as Map<String, dynamic>;
  final drafts = (proposal['activities'] as List)
      .map((value) => Map<String, dynamic>.from(value as Map))
      .toList();

  test('propuesta exclusivamente local con cuatro tipos distintos', () {
    expect(proposal['localOnly'], isTrue);
    expect(drafts.map((draft) => draft['type']).toSet(), {
      'sequence',
      'dragDrop',
      'pictogram',
      'timer',
    });
    expect(drafts, hasLength(4));
    for (final draft in drafts) {
      expect(draft.keys, isNot(contains('id')));
      expect(draft.keys, isNot(contains('childId')));
      expect(draft.keys, isNot(contains('therapyId')));
      expect(draft.keys, isNot(contains('psychologistId')));
    }
  });

  for (final draft in drafts) {
    test('${draft['type']}: esquema real válido y router Preview listo', () {
      final activity = ActivityModel.fromMap({
        ...draft,
        'childId': 'local-only-child',
        'therapyId': 'local-only-therapy',
        'psychologistId': 'local-only-professional',
        'createdAt': DateTime(2026, 10, 1).toIso8601String(),
      }, id: 'local-only-${draft['type']}');
      expect(activity.status, ActivityStatus.assigned);
      expect(activity.difficulty, 1);
      expect(activity.title.trim(), isNotEmpty);
      expect(activity.instructions.trim(), isNotEmpty);
      expect(activity.configuration['version'], 1);
      final config = ActivityConfigurationFactory.fromMap(
        activity.type,
        activity.configuration,
      )!;
      expect(config.isValid, isTrue);
      expect(config.toMap(), activity.configuration);
      final router = buildActivityPreviewRouter();
      expect(router.isPreview, isTrue);
      expect(router.resolve(activity).state, ActivityExecutionState.ready);
    });
  }

  test('orden, opciones y duración coinciden con la petición', () {
    final sequence = SequenceActivityConfig.fromMap(drafts[0]['configuration']);
    expect(sequence.items.map((item) => item.label), [
      'Preparar',
      'Realizar',
      'Terminar',
    ]);
    expect(sequence.items.map((item) => item.order), [0, 1, 2]);
    final pictogram = PictogramActivityConfig.fromMap(
      drafts[2]['configuration'],
    );
    expect(pictogram.options.map((option) => option.label), [
      'Continuar',
      'Descansar',
    ]);
    expect(hasDuplicatePictogramLabels(pictogram.options), isFalse);
    final timer = TimerActivityConfig.fromMap(drafts[3]['configuration']);
    expect(timer.durationSeconds, 10);
    expect(timer.label, 'Pausa breve');
  });

  test(
    'DragDrop independiente conserva las relaciones observadas sin huérfanos',
    () {
      final config = DragDropActivityConfig.fromMap(drafts[1]['configuration']);
      expect(config.targets.map((target) => target.label), [
        'Frutas',
        'Verduras',
      ]);
      expect(config.items, hasLength(4));
      expect(hasDuplicateDragDropTargetLabels(config.targets), isFalse);
      expect(hasDuplicateDragDropItemLabels(config.items), isFalse);
      expect(hasOrphanDragDropItems(config.items, config.targets), isFalse);
      final targets = {
        for (final target in config.targets) target.id: target.label,
      };
      expect(
        {for (final item in config.items) item.label: targets[item.targetId]},
        {
          'Manzana': 'Frutas',
          'Pera': 'Frutas',
          'zanahoria': 'Verduras',
          'Brocoli': 'Verduras',
        },
      );
    },
  );
}
