import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tea_app/features/activities/config/models/activity_configurations.dart';
import 'package:tea_app/services/activity_service.dart';
import 'package:tea_app/services/firestore_service.dart';

const _path = 'activities/authorized-motor';
const _config = MotorActivityConfig(
  steps: [
    MotorStepConfig(
      id: 'motor-hands-1',
      instruction: 'Abre y cierra suavemente las manos',
    ),
  ],
);

Map<String, dynamic> _original() => {
  'psychologistId': 'professional-local',
  'childId': 'child-local',
  'therapyId': 'therapy-local',
  'type': 'motor',
  'status': 'assigned',
  'configuration': <String, dynamic>{},
  'title': 'Motor antigua local',
  'description': 'Descripción conservada',
  'difficulty': 2,
  'instructions': 'Instrucciones conservadas',
  'createdAt': Timestamp.fromDate(DateTime.utc(2026, 10, 1)),
  'updatedAt': Timestamp.fromDate(DateTime.utc(2026, 10, 2)),
  'extraField': {'must': 'survive'},
};

Future<void> _configure(
  _MemoryFirestore db, {
  String activityId = 'authorized-motor',
  String psychologistId = 'professional-local',
  String childId = 'child-local',
  String therapyId = 'therapy-local',
  MotorActivityConfig configuration = _config,
}) =>
    ActivityService(firestoreService: FirestoreService(firestore: db))
        .configureUnconfiguredAssignedMotorActivity(
          activityId: activityId,
          psychologistId: psychologistId,
          childId: childId,
          therapyId: therapyId,
          configuration: configuration,
        );

void main() {
  test(
    'actualiza solo configuration y conserva absolutamente los demás campos',
    () async {
      final db = _MemoryFirestore();
      final original = _original();
      await _configure(db);
      expect(db.documents[_path], {
        ...original,
        'configuration': _config.toMap(),
      });
      expect(db.committed, hasLength(1));
      expect(db.committed.single.keys, ['configuration']);
      expect(db.reads, [_path]);
      expect(db.documents['activities/other-motor'], original);
    },
  );

  test('actividad inexistente no crea documentos', () async {
    final db = _MemoryFirestore()..documents.remove(_path);
    await expectLater(_configure(db), throwsStateError);
    expect(db.documents.containsKey(_path), isFalse);
    expect(db.committed, isEmpty);
  });

  test('ID solicitado diferente no modifica la actividad autorizada', () async {
    final db = _MemoryFirestore();
    await expectLater(_configure(db, activityId: 'missing'), throwsStateError);
    expect(db.documents[_path], _original());
    expect(db.committed, isEmpty);
  });

  test('rechaza un snapshot con ID distinto del solicitado', () async {
    final db = _MemoryFirestore()..snapshotIdOverride = 'wrong-id';
    await expectLater(_configure(db), throwsStateError);
    expect(db.committed, isEmpty);
  });

  for (final entry in {
    'psychologistId': 'other-professional',
    'childId': 'other-child',
    'therapyId': 'other-therapy',
    'type': 'sequence',
    'status': 'inProgress',
  }.entries) {
    test('rechaza ${entry.key} diferente sin escribir', () async {
      final db = _MemoryFirestore();
      db.documents[_path]![entry.key] = entry.value;
      final before = Map<String, dynamic>.from(db.documents[_path]!);
      await expectLater(_configure(db), throwsStateError);
      expect(db.documents[_path], before);
      expect(db.committed, isEmpty);
    });
  }

  for (final status in ['completed', 'cancelled']) {
    test('rechaza estado $status', () async {
      final db = _MemoryFirestore();
      db.documents[_path]!['status'] = status;
      await expectLater(_configure(db), throwsStateError);
      expect(db.committed, isEmpty);
    });
  }

  for (final current in [
    null,
    [],
    {'version': 1},
    _config.toMap(),
  ]) {
    test(
      'rechaza configuración actual no vacía o malformada: $current',
      () async {
        final db = _MemoryFirestore();
        db.documents[_path]!['configuration'] = current;
        await expectLater(_configure(db), throwsStateError);
        expect(db.documents[_path]!['configuration'], current);
        expect(db.committed, isEmpty);
      },
    );
  }

  final invalid = <MotorActivityConfig>[
    const MotorActivityConfig(),
    MotorActivityConfig(version: 2, steps: _config.steps),
    const MotorActivityConfig(
      steps: [MotorStepConfig(id: '', instruction: 'Paso')],
    ),
    const MotorActivityConfig(
      steps: [MotorStepConfig(id: 'a', instruction: ' ')],
    ),
    const MotorActivityConfig(
      steps: [
        MotorStepConfig(id: 'a', instruction: 'Paso', durationSeconds: 0),
      ],
    ),
    const MotorActivityConfig(
      steps: [MotorStepConfig(id: 'a', instruction: 'Paso', repetitions: -1)],
    ),
    const MotorActivityConfig(
      steps: [
        MotorStepConfig(id: 'a', instruction: 'Uno'),
        MotorStepConfig(id: 'a', instruction: 'Dos'),
      ],
    ),
  ];
  for (var i = 0; i < invalid.length; i++) {
    test('rechaza configuración nueva inválida $i antes de leer', () async {
      final db = _MemoryFirestore();
      await expectLater(
        _configure(db, configuration: invalid[i]),
        throwsArgumentError,
      );
      expect(db.reads, isEmpty);
      expect(db.committed, isEmpty);
    });
  }

  test('rechaza identificadores vacíos, ambiguos o rutas anidadas', () async {
    final db = _MemoryFirestore();
    for (final value in ['', ' ', 'authorized-motor ', 'parent/child']) {
      await expectLater(_configure(db, activityId: value), throwsArgumentError);
      await expectLater(_configure(db, childId: value), throwsArgumentError);
      await expectLater(_configure(db, therapyId: value), throwsArgumentError);
      await expectLater(
        _configure(db, psychologistId: value),
        throwsArgumentError,
      );
    }
    expect(db.reads, isEmpty);
    expect(db.committed, isEmpty);
  });

  test(
    'reintento después de éxito rechaza incluso la misma configuración',
    () async {
      final db = _MemoryFirestore();
      await _configure(db);
      await expectLater(_configure(db), throwsStateError);
      expect(db.committed, hasLength(1));
    },
  );

  test('respuesta ambigua después del commit no permite sobrescribir al reintentar', () async {
    final db = _MemoryFirestore()..failAfterCommit = true;
    await expectLater(_configure(db), throwsA(isA<FirebaseException>()));
    await expectLater(_configure(db), throwsStateError);
    expect(db.committed, hasLength(1));
    expect(db.documents[_path]!['configuration'], _config.toMap());
  });

  for (final mutation in [
    {'configuration': _config.toMap()},
    {'status': 'cancelled'},
    {'childId': 'other-child'},
    {'therapyId': 'other-therapy'},
    {'psychologistId': 'other-professional'},
    {'type': 'timer'},
  ]) {
    test(
      'conflicto concurrente se relee y rechaza: ${mutation.keys.single}',
      () async {
        final db = _MemoryFirestore();
        db.beforeFirstCommit = () => db.mutate(mutation);
        await expectLater(_configure(db), throwsStateError);
        expect(db.attempts, 2);
        expect(db.committed, isEmpty);
        for (final entry in mutation.entries) {
          expect(db.documents[_path]![entry.key], entry.value);
        }
      },
    );
  }

  test('el borrado concurrente no recrea el documento', () async {
    final db = _MemoryFirestore();
    db.beforeFirstCommit = () {
      db.documents.remove(_path);
      db.version++;
    };
    await expectLater(_configure(db), throwsStateError);
    expect(db.documents.containsKey(_path), isFalse);
    expect(db.committed, isEmpty);
  });

  test(
    'cambio concurrente de título y updatedAt se conserva tras reintento',
    () async {
      final db = _MemoryFirestore();
      final updated = Timestamp.fromDate(DateTime.utc(2026, 10, 3));
      db.beforeFirstCommit = () =>
          db.mutate({'title': 'Nuevo título', 'updatedAt': updated});
      await _configure(db);
      expect(db.attempts, 2);
      expect(db.committed, hasLength(1));
      expect(db.documents[_path], {
        ..._original(),
        'title': 'Nuevo título',
        'updatedAt': updated,
        'configuration': _config.toMap(),
      });
    },
  );

  test('dos operaciones simultáneas: solo una puede confirmar', () async {
    final db = _MemoryFirestore();
    final firstRead = Completer<void>();
    final releaseFirst = Completer<void>();
    db.afterFirstRead = () async {
      firstRead.complete();
      await releaseFirst.future;
    };
    final first = _configure(db);
    final rejected = expectLater(first, throwsStateError);
    await firstRead.future;
    const winner = MotorActivityConfig(
      steps: [
        MotorStepConfig(id: 'winner', instruction: 'Configuración concurrente'),
      ],
    );
    await _configure(db, configuration: winner);
    releaseFirst.complete();
    await rejected;
    expect(db.committed, hasLength(1));
    expect(db.documents[_path]!['configuration'], winner.toMap());
  });

  test(
    'la copia defensiva ignora mutaciones de la lista del llamador',
    () async {
      final db = _MemoryFirestore();
      final steps = List<MotorStepConfig>.from(_config.steps);
      db.afterFirstRead = () async {
        steps.clear();
      };
      await _configure(db, configuration: MotorActivityConfig(steps: steps));
      expect(db.documents[_path]!['configuration'], _config.toMap());
    },
  );
}

// In-memory optimistic concurrency double. Exercises the actual Dart service,
// not a network emulator or Firestore Security Rules. No Firebase app is started.
class _MemoryFirestore extends Fake implements FirebaseFirestore {
  final documents = {_path: _original(), 'activities/other-motor': _original()};
  final reads = <String>[];
  final committed = <Map<Object, Object?>>[];
  int version = 0;
  int attempts = 0;
  String? snapshotIdOverride;
  void Function()? beforeFirstCommit;
  Future<void> Function()? afterFirstRead;
  bool failAfterCommit = false;

  void mutate(Map<String, dynamic> patch) {
    documents[_path]!.addAll(patch);
    version++;
  }

  @override
  CollectionReference<Map<String, dynamic>> collection(String collectionPath) =>
      _Collection(collectionPath);

  @override
  Future<T> runTransaction<T>(
    TransactionHandler<T> transactionHandler, {
    Duration timeout = const Duration(seconds: 30),
    int maxAttempts = 5,
  }) async {
    for (var i = 0; i < maxAttempts; i++) {
      attempts++;
      final transaction = _Transaction(this);
      final result = await transactionHandler(transaction);
      final hook = beforeFirstCommit;
      beforeFirstCommit = null;
      hook?.call();
      if (transaction.readVersion != version) continue;
      for (final operation in transaction.pending) {
        documents[operation.$1]!.addAll(
          Map<String, dynamic>.from(operation.$2),
        );
        committed.add(operation.$2);
      }
      version++;
      if (failAfterCommit) {
        failAfterCommit = false;
        throw FirebaseException(plugin: 'cloud_firestore', code: 'unavailable');
      }
      return result;
    }
    throw StateError('Transaction retry limit');
  }
}

// SDK interfaces are sealed for production; these are isolated test doubles.
// ignore: subtype_of_sealed_class
class _Collection extends Fake
    implements CollectionReference<Map<String, dynamic>> {
  final String path;
  _Collection(this.path);
  @override
  DocumentReference<Map<String, dynamic>> doc([String? path]) =>
      _Reference('${this.path}/$path');
}

// ignore: subtype_of_sealed_class
class _Reference extends Fake
    implements DocumentReference<Map<String, dynamic>> {
  @override
  final String path;
  _Reference(this.path);
  @override
  String get id => path.split('/').last;
}

// ignore: subtype_of_sealed_class
class _Snapshot<T> extends Fake implements DocumentSnapshot<T> {
  @override
  final String id;
  final T? value;
  _Snapshot(this.id, this.value);
  @override
  bool get exists => value != null;
  @override
  T? data() => value;
}

class _Transaction extends Fake implements Transaction {
  final _MemoryFirestore db;
  int? readVersion;
  final pending = <(String, Map<Object, Object?>)>[];
  _Transaction(this.db);
  @override
  Future<DocumentSnapshot<T>> get<T extends Object?>(
    DocumentReference<T> reference,
  ) async {
    readVersion = db.version;
    db.reads.add(reference.path);
    final data = db.documents[reference.path];
    final snapshot = _Snapshot<T>(
      db.snapshotIdOverride ?? reference.id,
      data == null ? null : Map<String, dynamic>.from(data) as T,
    );
    final hook = db.afterFirstRead;
    db.afterFirstRead = null;
    await hook?.call();
    return snapshot;
  }

  @override
  Transaction update(DocumentReference reference, Map<Object, Object?> data) {
    pending.add((reference.path, data));
    return this;
  }
}
