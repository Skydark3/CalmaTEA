# FASE 10 — Auditoría de ausencia de escrituras en Preview

Fecha: 2026-11-16. Proyecto local: `C:\TEA`.

## Alcance y procedencia de la evidencia

El usuario confirmó manualmente que Trazado, Emociones, Emparejamiento y Motor funcionan con sus cuentas existentes en Firebase real y modo Preview. Se registra como validación manual del usuario, no como una prueba Android ejecutada por el agente en esta intervención.

Esta intervención audita el código local y ejecuta pruebas Flutter sin inicializar Firebase. No se conecta a `calmatea-4c781` ni utiliza Admin SDK, ADC, credenciales de usuario o el Emulator Suite.

## Conclusión del flujo de código

En las rutas Preview auditadas no se invocan escrituras sobre `sessions`, `activityResults` ni `activeExecutionSessions`.

| Operación | Comportamiento de Preview |
| --- | --- |
| Abrir actividad | ChildShell selecciona el router Preview; ChildActivitiesScreen omite el coordinador persistente. |
| Iniciar | El adaptador genera un identificador efímero en memoria; no crea documentos. |
| Completar | completeSession del adaptador es un método vacío; solo cambia el estado local de la UI. |
| Repetir | El controlador vuelve a iniciar con el mismo adaptador efímero. |
| Atrás / botón de salida | Solicita confirmación; interruptSession del adaptador es vacío. |
| Cancelar la salida | Continúa el intento local sin llamar al coordinador de bloqueos. |
| Volver después de completar | Cierra la ruta sin una escritura adicional. |
| Destruir pantalla | dispose libera listeners, controladores y datos temporales; no guarda. |
| Reintentar / comprobar cierre ambiguo | Los controladores conservan la misma dependencia inyectada; getSession y getResult de Preview devuelven null sin consultas. Los adaptadores reales de Preview no generan fallos de red. |

Los cuatro handlers inyectan explícitamente su `*PreviewPersistence` y `previewMode: true`. Por ello no se evalúa la alternativa `widget.persistence ?? *ExecutionServicePersistence()` de las pantallas.

El servicio persistente sí contiene las transacciones que crean/actualizan sesiones, resultados y bloqueos, pero no es alcanzado por estas rutas Preview. ActivityExecutionResultService es de solo lectura. Importar sus clases en el controlador no las instancia ni ejecuta transacciones.

ChildActivityService solo lee perfil y actividades autorizadas. No se encontró un cambio de ActivityStatus, guardado indirecto desde helpers visuales ni un guardado en dispose para los motores auditados.

## Archivos inspeccionados

- `lib/core/config/phase10_feature_flags.dart`.
- `lib/features/child/child_shell.dart`.
- `lib/features/child/activities/child_activities_screen.dart` (preparación y apertura).
- `lib/features/activities/execution/activity_execution_router.dart`.
- `lib/features/child/activities/execution/activity_preview_router.dart`.
- `lib/features/child/activities/execution/activity_preview_persistence.dart`.
- Bajo `lib/features/child/activities/execution/`: pantallas y controladores `tracing_execution_*`, `emotion_execution_*`, `matching_execution_*`, `motor_execution_*`; utilidades correspondientes revisadas para referencias de almacenamiento/red.
- `lib/features/child/activities/execution/activity_execution_ui_text.dart` y componentes visuales compartidos.
- `lib/services/activity_execution_session_service.dart` (inicio, cierre, interrupción y transacciones).
- `lib/services/activity_execution_result_service.dart`.
- `lib/services/firestore_service.dart`.
- `lib/services/child_activity_service.dart`.
- Pruebas existentes de adaptadores Preview, router, flags, ChildShell, coordinador de bloqueos y pantallas/controladores de los cuatro motores.

## Cobertura faltante y cambios

Las pruebas previas cubrían el adaptador efímero aislado, el registro de los handlers y pantallas con persistencia falsa. Faltaba comprobar conjuntamente el router real de Preview y el ciclo de vida completo de estas cuatro pantallas con sus adaptadores reales.

Se añadió únicamente:

- `test/features/child/preview_lifecycle_no_persistence_test.dart`: ocho regresiones, dos por motor.
- Este informe.

Las regresiones abren ChildActivitiesScreen con el router real de ChildShell en modo Preview, verifican el tipo concreto del adaptador y ejecutan:

1. Iniciar, completar, repetir, cancelar Atrás, confirmar Atrás, reabrir, completar nuevamente y volver.
2. Destruir una ruta activa, volver a abrir y salir por el botón con confirmación.

Un coordinador de prueba cuenta y rechaza cualquier intento de adquirir o liberar un bloqueo persistente; se comprueba que tuvo cero llamadas. Se comprueba también que no hay aplicaciones Firebase inicializadas, que ActivityModel no cambia y que la UI no presenta el resultado como guardado.

Las pruebas no son una captura de tráfico de producción ni una lectura de sus colecciones. Respaldan el aislamiento de dependencias observado en el código.

Durante la construcción de la prueba se corrigieron un campo obligatorio omitido del fixture y dos selectores de botones. No fueron defectos de la aplicación y no se alteró código de producción para hacer pasar pruebas.

## Validaciones ejecutadas

- `dart format test/features/child/preview_lifecycle_no_persistence_test.dart`: realizado.
- `flutter analyze`: sin problemas, exit code 0.
- Suite focalizada: **140/140 aprobadas**, exit code 0, incluidas las ocho regresiones nuevas.
- Suite Flutter completa: **488/488 aprobadas**, exit code 0 (480 existentes + 8 nuevas).
- Firestore Rules, E2E de Firebase y Android: no reejecutados en esta auditoría; no se cambiaron reglas, servicios ni código de aplicación.

La suite focalizada incluye estos 14 archivos:

```text
test/features/child/preview_lifecycle_no_persistence_test.dart
test/activity_preview_persistence_test.dart
test/activity_execution_router_test.dart
test/phase10_feature_flags_test.dart
test/features/child/child_shell_test.dart
test/features/child/child_activities_transactional_lock_test.dart
test/features/child/tracing_execution_controller_test.dart
test/features/child/tracing_execution_screen_test.dart
test/features/child/emotion_execution_controller_test.dart
test/features/child/emotion_execution_screen_test.dart
test/features/child/matching_execution_controller_test.dart
test/features/child/matching_execution_screen_test.dart
test/features/child/motor_execution_controller_test.dart
test/features/child/motor_execution_screen_test.dart
```

Comandos: `flutter test <los 14 archivos anteriores> --reporter expanded`, `flutter analyze` y `flutter test --reporter expanded`. No se pasaron dart-defines para habilitar ejecución persistente, historial o métricas.

## Riesgos y límites

1. **No se certificó directamente el estado de Firebase real.** No se ejecutó una consulta de documentos de producción. No se afirma que las colecciones estén vacías ni que nunca hayan recibido escrituras. Tampoco hay una comparación servidor antes/después de las pruebas manuales que permita atribuir retrospectivamente cambios a una ejecución concreta.
2. La conclusión aplica al código auditado y al enrutamiento Preview. No certifica los flags o el binario de cada instalación pasada o futura.
3. `previewMode` controla textos; por sí solo no desactiva la persistencia. Las pantallas construidas directamente sin adaptador recurren al servicio persistente. El router actual sí inyecta los adaptadores correctos; las nuevas regresiones protegen ese contrato. No se detectó que Preview tome el camino persistente.
4. Los feature flags no sustituyen las reglas de autorización de Firestore. No se probaron permisos de producción ni se modificaron.
5. Para certificar documentos reales haría falta una verificación de servidor, de solo lectura y acotada a la cuenta/paciente autorizados, con permisos disponibles y evidencia comparable. No debe ampliarse el acceso ni borrar documentos para efectuarla. Un documento preexistente no demuestra que lo haya creado Preview.

## Estado

Auditoría de código Preview: sin ruta de escritura encontrada en los cuatro motores revisados. Suite focalizada 140/140 y suite completa 488/488 aprobadas. Certificación directa de documentos reales: no realizada.

Sin modificaciones de cuentas, pacientes, actividades, reglas, índices o Functions; sin despliegues, Git, nuevos APK ni activación de persistencia. El paquete congelado de preflight no se modificó. FASE 10 continúa abierta; no se inicia FASE 11.
