import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:tea_app/core/config/phase10_feature_flags.dart';
import 'package:tea_app/features/activities/config/models/activity_configurations.dart';
import 'package:tea_app/services/activity_service.dart';
import 'package:tea_app/services/firestore_service.dart';

const _project = 'demo-calmatea-local';
const _options = FirebaseOptions(
  apiKey: 'demo-only-not-a-real-key',
  appId: '1:1234567890:android:0000000000000000',
  messagingSenderId: '1234567890',
  projectId: _project,
);
const _config = MotorActivityConfig(
  steps: [
    MotorStepConfig(
      id: 'hands-local-1',
      instruction: 'Abre y cierra suavemente las manos',
    ),
  ],
);

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets(
    'real Dart Motor configuration transaction against published-rules Emulator',
    (tester) async {
      if (!const bool.fromEnvironment('USE_FIREBASE_EMULATORS') ||
          Phase10Features.activityExecutionEnabled ||
          Phase10Features.activityPreviewEnabled ||
          Phase10Features.executionHistoryEnabled ||
          Phase10Features.executionMetricsEnabled) {
        throw StateError(
          'Only explicitly local Emulator tests with all execution features off are allowed.',
        );
      }
      // Never invokes the app main/AuthGate/bootstrap or uses real FirebaseOptions.
      // All Firebase clients are named, demo-only and injected into the real service.
      // FlutterFire requires a default app internally even for named clients.
      // Explicit demo options only: fail before any Auth/Firestore use if mismatched.
      final defaultApp = await Firebase.initializeApp(options: _options);
      if (defaultApp.options.projectId != _project) {
        throw StateError('Non-demo default app forbidden');
      }
      final a = await _Client.open('motor-config-a');
      final b = await _Client.open('motor-config-b');
      try {
        final uid = a.auth.currentUser!.uid;
        Future<Map<String, dynamic>> read(String suffix) async =>
            (await a.db
                    .collection('activities')
                    .doc('motor-config-$suffix')
                    .get(const GetOptions(source: Source.server)))
                .data()!;
        Future<void> configure(
          String suffix, {
          MotorActivityConfig config = _config,
          _Client? client,
        }) {
          final c = client ?? a;
          return ActivityService(
            firestoreService: FirestoreService(firestore: c.observed),
          ).configureUnconfiguredAssignedMotorActivity(
            activityId: 'motor-config-$suffix',
            psychologistId: uid,
            childId: 'motor-config-child',
            therapyId: 'motor-config-therapy',
            configuration: config,
          );
        }

        Future<void> rejected(
          String suffix, {
          MotorActivityConfig config = _config,
        }) async {
          a.observed.callbackErrors.clear();
          Object? failure;
          try {
            await configure(suffix, config: config);
          } catch (e) {
            failure = e;
          }
          expect(failure, isNotNull);
          // Distinguish the service guard from Security Rules even when Android
          // wraps a callback StateError as cloud_firestore/unknown.
          if (config.isValid) {
            expect(
              a.observed.callbackErrors.any((e) => e is StateError),
              isTrue,
            );
          } else {
            expect(failure, isArgumentError);
          }
          expect(
            failure is FirebaseException && failure.code == 'permission-denied',
            isFalse,
          );
          print('MOTOR_EMULATOR guard rejected $suffix; no rules denial');
        }

        final before = await read('success');
        await configure('success');
        final after = await read('success');
        expect(after, {...before, 'configuration': _config.toMap()});
        expect(after['updatedAt'], before['updatedAt']);
        expect(
          MotorActivityConfig.fromMap(after['configuration']).isValid,
          isTrue,
        );
        expect(a.observed.patches.single.keys, ['configuration']);
        print(
          'MOTOR_EMULATOR success: only configuration changed, updatedAt preserved',
        );

        // Published rules require resource ownership to read: a missing document
        // is denied before snapshot.exists can be checked by the Dart guard.
        a.observed.callbackErrors.clear();
        Object? missingError;
        try {
          await configure('missing');
        } catch (e) {
          missingError = e;
        }
        expect(
          a.observed.callbackErrors.whereType<FirebaseException>().any(
                (e) => e.code == 'permission-denied',
              ) ||
              (missingError is FirebaseException &&
                  missingError.code == 'permission-denied'),
          isTrue,
        );
        expect(a.observed.callbackErrors.any((e) => e is StateError), isFalse);
        print('MOTOR_EMULATOR Security Rules denied missing-document read');
        for (final suffix in [
          'wrongPatient',
          'wrongTherapy',
          'wrongType',
          'wrongStatus',
          'configured',
        ]) {
          final original = await read(suffix);
          await rejected(suffix);
          expect(await read(suffix), original);
        }
        final invalidBefore = await read('invalidNew');
        await rejected('invalidNew', config: const MotorActivityConfig());
        expect(await read('invalidNew'), invalidBefore);
        await rejected('success');
        expect(await read('success'), after);

        // Ownership mismatch in the method is separately checked on a document
        // readable to the authenticated owner, by passing another expected UID.
        a.observed.callbackErrors.clear();
        Object? mismatch;
        try {
          await ActivityService(
            firestoreService: FirestoreService(firestore: a.observed),
          ).configureUnconfiguredAssignedMotorActivity(
            activityId: 'motor-config-invalidNew',
            psychologistId: 'not-the-owner',
            childId: 'motor-config-child',
            therapyId: 'motor-config-therapy',
            configuration: _config,
          );
        } catch (e) {
          mismatch = e;
        }
        expect(mismatch, isNotNull);
        expect(a.observed.callbackErrors.any((e) => e is StateError), isTrue);
        expect(await read('invalidNew'), invalidBefore);
        print('MOTOR_EMULATOR owner guard rejected mismatch');

        // The foreign document cannot even be read: this is Rules, not the guard.
        a.observed.callbackErrors.clear();
        Object? denied;
        try {
          await configure('ruleDenied');
        } catch (e) {
          denied = e;
        }
        final ruleError =
            a.observed.callbackErrors.whereType<FirebaseException>().any(
              (e) => e.code == 'permission-denied',
            ) ||
            (denied is FirebaseException && denied.code == 'permission-denied');
        expect(ruleError, isTrue);
        expect(a.observed.callbackErrors.any((e) => e is StateError), isFalse);
        print('MOTOR_EMULATOR Security Rules denied foreign owner read');

        const concurrent = MotorActivityConfig(
          steps: [
            MotorStepConfig(
              id: 'concurrent-local',
              instruction: 'Configuración del segundo cliente',
            ),
          ],
        );
        for (var round = 0; round < 3; round++) {
          final suffix = 'race$round';
          final original = await read(suffix);
          final attemptsBefore = a.observed.attempts + b.observed.attempts;
          Future<bool> attempt(
            _Client client,
            MotorActivityConfig config,
          ) async {
            try {
              await configure(suffix, config: config, client: client);
              return true;
            } catch (e) {
              return false;
            }
          }

          a.observed.callbackErrors.clear();
          b.observed.callbackErrors.clear();
          final outcomes = await Future.wait([
            attempt(a, _config),
            attempt(b, concurrent),
          ]);
          expect(outcomes.where((success) => success), hasLength(1));
          final concurrentAttempts =
              a.observed.attempts + b.observed.attempts - attemptsBefore;
          final loser = outcomes[0] ? b : a;
          expect(
            loser.observed.callbackErrors.any((e) => e is StateError),
            isTrue,
          );
          final winner = outcomes[0] ? _config : concurrent;
          expect(await read(suffix), {
            ...original,
            'configuration': winner.toMap(),
          });
          await rejected(suffix);
          expect(await read(suffix), {
            ...original,
            'configuration': winner.toMap(),
          });
          print(
            'MOTOR_EMULATOR concurrency round $round: one winner, native callbacks=$concurrentAttempts; loser rejected by state guard',
          );
        }
        print(
          'MOTOR_EMULATOR ALL CHECKS PASSED; project=demo-calmatea-local; real service; native Android SDK',
        );
      } finally {
        await b.close();
        await a.close();
      }
    },
    timeout: const Timeout(Duration(minutes: 5)),
  );
}

class _Client {
  final FirebaseApp app;
  final FirebaseAuth auth;
  final FirebaseFirestore db;
  final _ObservedFirestore observed;
  _Client(this.app, this.auth, this.db) : observed = _ObservedFirestore(db);
  static Future<_Client> open(String name) async {
    final app = await Firebase.initializeApp(name: name, options: _options);
    if (app.options.projectId != _project)
      throw StateError('Non-demo project forbidden');
    final auth = FirebaseAuth.instanceFor(app: app);
    await auth.useAuthEmulator('10.0.2.2', 9099, automaticHostMapping: false);
    final db = FirebaseFirestore.instanceFor(app: app);
    db.useFirestoreEmulator('10.0.2.2', 8080, automaticHostMapping: false);
    db.settings = const Settings(persistenceEnabled: false);
    await auth.signInWithEmailAndPassword(
      email: 'motor-config-owner@calmatea.test',
      password: 'Local-Motor-Only-2026!',
    );
    return _Client(app, auth, db);
  }

  Future<void> close() async {
    await auth.signOut();
    await db.terminate();
    await app.delete();
  }
}

// Observes callbacks/patches without simulating reads, writes or retries.
// The SDK executes every transaction against the local Firestore Emulator.
class _ObservedFirestore extends Fake implements FirebaseFirestore {
  final FirebaseFirestore delegate;
  final callbackErrors = <Object>[];
  final patches = <Map<Object, Object?>>[];
  int attempts = 0;
  _ObservedFirestore(this.delegate);
  @override
  CollectionReference<Map<String, dynamic>> collection(String path) =>
      delegate.collection(path);
  @override
  Future<T> runTransaction<T>(
    TransactionHandler<T> handler, {
    Duration timeout = const Duration(seconds: 30),
    int maxAttempts = 5,
  }) => delegate.runTransaction(
    (transaction) async {
      attempts++;
      try {
        return await handler(_ObservedTransaction(transaction, patches));
      } catch (e) {
        callbackErrors.add(e);
        rethrow;
      }
    },
    timeout: timeout,
    maxAttempts: maxAttempts,
  );
}

class _ObservedTransaction extends Fake implements Transaction {
  final Transaction delegate;
  final List<Map<Object, Object?>> patches;
  _ObservedTransaction(this.delegate, this.patches);
  @override
  Future<DocumentSnapshot<T>> get<T extends Object?>(
    DocumentReference<T> reference,
  ) => delegate.get(reference);
  @override
  Transaction update(DocumentReference reference, Map<Object, Object?> data) {
    patches.add(Map.of(data));
    delegate.update(reference, data);
    return this;
  }
}
