# FASE 10 — Motor: integración con Firestore Emulator

Fecha: 17/11/2026, America/Bogota.
Resultado: APROBADA contra el respaldo publicado; vigencia del despliegue no certificada.

## Aislamiento

- Proyecto exclusivo: demo-calmatea-local.
- Auth: 127.0.0.1:9099. Firestore: 127.0.0.1:8080.
- SDK nativo Android, Medium_Phone_API_37.0, emulator-5554.
- Se invoca el método Dart real de ActivityService con clientes inyectados.
  El observador delega lecturas, escrituras y transacciones al SDK; no simula
  almacenamiento, commits ni reintentos.
- Apps Firebase por defecto y nombradas inicializadas con opciones ficticias
  explícitas del proyecto demo; sin usar main(), AuthGate ni FirebaseOptions reales.
- Ejecución, Preview, historial y métricas desactivados en este runner.
- Dos cuentas ficticias Auth, un paciente, dos terapias y doce actividades locales.
  La preparación y verificación final usan contexts sin reglas SOLO del Emulator;
  la operación real del servicio sí se ejecuta autenticada bajo las reglas intactas.
- Ninguna cuenta o documento real utilizado, consultado o modificado.
- Sin despliegues ni operaciones Git.

## Reglas

Archivo intacto: tools/phase10-preflight-2026-11-01/backup/firestore.rules.
SHA-256: d3d6661464da65f0101bbc1304e1c452527f57d59216be8ec4e52d8cfe77029e.
Coincide con el contenido extraído de backup/ruleset.json.
Ruleset capturado: e906613f-fbdc-43c0-abbc-d548cfeeac45.
Respaldo del 31/10/2026, corroborado en el preflight del 01/11/2026.
No se consultó producción para verificar su vigencia actual.
No se modificaron reglas ni índices.

## Resultados finales

- emulators:exec: código de salida 0.
- Integración Android: 1/1 aprobada.
- Actualización correcta: lectura posterior idéntica salvo configuration.
  updatedAt, identidad y demás campos conservados.
- Documento inexistente: permission-denied impuesto por las reglas al leer;
  no llega al guard de existencia del servicio. No se crea el documento.
- Propietario esperado, paciente, terapia, tipo o estado diferentes:
  rechazados por los guards del servicio cuando la lectura está autorizada.
- Configuración ya existente o nueva configuración inválida: rechazadas.
- Documento de propietario ajeno: lectura denegada por Security Rules.
- Repetición tras éxito: rechazada incluso con configuración idéntica.
- Tres rondas de operaciones concurrentes con clientes SDK independientes:
  exactamente un ganador en cada una. Callbacks nativos del par: 2, 3, 3.
  Las rondas con 3 callbacks demuestran reintento real del SDK por conflicto.
  El perdedor relee y es rechazado por el guard; no sobrescribe al ganador.
- Verificación independiente desde Node contra el servidor local: doce fixtures
  conservados, título, descripción, instrucciones, dificultad y timestamps intactos.
- sessions, activityResults y activeExecutionSessions: cero documentos.
- Emuladores apagados automáticamente al finalizar; sin importación/exportación.
- flutter analyze --no-pub: sin problemas (18,4 segundos).
- Advertencias Java/Kotlin no bloqueantes durante Gradle.
  No se observaron advertencias de límites de evaluación de reglas en el último recorrido.

## Ajustes del harness, no del servicio

1. Se situó la configuración dedicada en la raíz para que Firebase CLI permita
   referenciar el respaldo sin copiarlo ni alterarlo.
2. Se inicializó también la app Firebase por defecto con opciones demo explícitas,
   requisito interno de FlutterFire incluso usando clientes nombrados.
3. Se clasificó correctamente la denegación de lectura de documentos inexistentes
   como Security Rules, no como un error del validador de la implementación.

No se modificó ActivityService durante esta validación de integración.

## Archivos y reproducción

- firebase.motor-config-emulator.json
- integration_test/motor_configuration_emulator_test.dart
- tools/motor-config-emulator/seed.cjs
- tools/motor-config-emulator/run.cjs
- tools/motor-config-emulator/verify.cjs
- Este informe.

Desde C:\TEA, con Java del jbr de Android Studio en JAVA_HOME/PATH y el AVD iniciado:

    firebase.cmd emulators:exec --project demo-calmatea-local --config firebase.motor-config-emulator.json --only auth,firestore "node tools/motor-config-emulator/run.cjs"

El runner comprueba proyecto y endpoints locales; el seed verifica el hash.
Los fixtures son nuevos al iniciar cada instancia local del Emulator.

## Límites y pendientes

- Compatibilidad probada con el respaldo exacto, no con una lectura reciente
  de las reglas hoy desplegadas. No hace falta cambiar este respaldo para el patch.
- Dos clientes SDK independientes en un proceso Android; no dos dispositivos físicos.
- No se simuló pérdida arbitraria de conexión en este recorrido.
- El observador registra errores del callback para distinguir guards y reglas;
  Android puede envolver errores del callback en una excepción nativa genérica.
- El emulador Android queda con el runner temporal, no con la interfaz Preview
  profesional/infantil. No se restauró una compilación conectada a Firebase real.
- No se preparó APK entregable ni se cambió release.
- El documento Motor real no se modificó: requiere nueva autorización expresa.
- FASE 10 continúa abierta. No se inició FASE 11.
