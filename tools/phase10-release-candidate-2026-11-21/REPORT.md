# CalmaTEA — FASE 10: auditoría y candidato local revisado

Fecha: 21 de noviembre de 2026. Proyecto local: `C:\TEA`.

Dictamen: **APTO para solicitar autorización de despliegue controlado**, sujeto a los controles y limitaciones siguientes. No equivale a validar persistencia en producción ni a cerrar FASE 10. No se ejecutó ningún despliegue, escritura de datos reales u operación Git. No se inició FASE 11.

## 1. Archivos inspeccionados

- Seguridad y publicación: `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `.firebaserc`; manifiestos, respaldos, candidatos, verificadores y configuraciones de `tools/phase10-preflight-2026-11-01/`.
- Acceso y modelos: `lib/features/auth/presentation/auth_gate.dart`, `lib/models/user_model.dart`, `lib/models/activity_model.dart`, modelos de sesiones/resultados/historial; `lib/services/auth_service.dart`, `child_activity_service.dart`, `activity_service.dart`, `firestore_service.dart` y `child_service.dart`.
- Persistencia: `activity_execution_session_service.dart`, `activity_execution_result_service.dart`, `activity_execution_firestore_mapper.dart`.
- Historial y métricas: `patient_activity_history_service.dart`, `psychologist_execution_metrics_service.dart`, pantallas profesionales y sus pruebas.
- Habilitación y motores: `lib/core/config/phase10_feature_flags.dart`, `lib/features/child/child_shell.dart`, routers de ejecución/Preview, adaptadores efímeros, controladores de los ocho motores y pruebas de ciclo de vida.
- Integración: las doce suites E2E de `firestore-rules-test/`, `rules.test.js`, ejecutores/fixtures locales; `integration_test/firebase_emulator_android_test.dart` y `activity_session_status_change_checks.dart`.

## 2. Problemas detectados

1. **Privacidad del error de configuración.** `ActivityService` incluía el mapa rechazado y el error de conversión en `ArgumentError`. Una UI que registra la excepción podía exponer contenido de configuración. Ahora devuelve mensajes genéricos; no altera las validaciones ni los campos persistidos.
2. **Reversión histórica insegura para la integridad de actividades.** Restaurar sin más el respaldo anterior habilitaría de nuevo el cambio de tipo y el borrado físico. Se preparó una reversión distinta, sin modificar el paquete original, que conserva ambas protecciones.
3. **Cobertura explícita por motor.** Las suites existentes probaban resultados de los ocho motores e historial por separado. La integración Android ahora comprueba también el historial y detalle profesional de cada resultado después de completar/cancelar la actividad.

No se identificó un fallo adicional reproducible que justifique modificar los servicios de sesiones, motores, esquemas o reglas candidatas de persistencia.

## 3. Cambios locales

Archivos fuente modificados:

- `lib/services/activity_service.dart`: saneamiento de errores de configuración. Se conserva el comportamiento de `updateActivity()` y `configureUnconfiguredAssignedMotorActivity()`.
- `integration_test/activity_session_status_change_checks.dart`: consulta real de `PatientActivityHistoryService` y comprobación de identidad/tipo/métricas del resultado por cada motor y por ambos estados posteriores de la actividad.

Archivos creados:

- `test/activity_configuration_error_privacy_test.dart`: 16 regresiones, configuración inválida/malformada para ocho motores; canario privado ausente del error y cero accesos Firestore.
- `firebase.phase10-final-local.json`: configuración exclusivamente de emuladores, candidata exacta, puertos locales y proyecto impuesto por el ejecutor.
- Este directorio: copias identificadas de candidato, reversión protegida, tres configuraciones CLI sin hooks, verificadores, pruebas de reversión/metadatos, ejecutor local, evidencias, manifiesto e informe.

También se actualizaron logs/cachés/artefactos temporales propios de las pruebas. No se modificaron `firebase.json`, `.firebaserc`, reglas raíz, índices raíz, flags ni el paquete congelado. No se generó un APK entregable; Android compiló su artefacto temporal de integración.

## 4. Pruebas ejecutadas

Todas las pruebas Firebase utilizaron exclusivamente `demo-calmatea-local`, Auth Emulator y Firestore Emulator. Los datos son fixtures aislados. El ejecutor rechaza otro proyecto o hosts no previstos.

| Validación | Resultado | Alcance |
| --- | --- | --- |
| `dart format` en los tres Dart afectados | Correcto | Sin reformateo amplio |
| `flutter analyze --no-pub` | Sin problemas | Repetido después de ampliar la integración |
| Flutter focalizado | 71/71 | Privacidad 16, transacción Motor 35, integridad de actividades 20 |
| `flutter test --no-pub --concurrency=2 --reporter expanded` | 546/546 | Suite completa, incluidos Preview, flags, métricas, historial y ocho motores |
| Reglas candidatas | 32/32 | Positivos/negativos de autorización, atomicidad e integridad |
| Reversión protegida | 8/8 | Conserva administración/lectura infantil; deniega las tres colecciones FASE 10 sin borrar datos |
| FASE 10 E2E | 12/12 suites; 28 casos | Ocho motores, historial, métricas, integral y 17 casos de bloqueo/estado |
| Verificadores de metadatos offline | 11/11 | Proyecto erróneo, cambio concurrente de release, índice faltante/CREATING/extra, hashes y rechazo de reversión histórica |
| Android nativo | 2/2 | `Medium_Phone_API_37.0`; recorrido UI y servicio Dart real, con historial por motor |

Evidencia: `flutter-tests.log`, `firebase-tests.log`, `android-tests.log` y `validation-results.json`. El aumento de la suite no se atribuye íntegramente a este trabajo: se ejecutaron también las pruebas locales de borradores y transacción Motor que ya existían.

El recorrido UI visita los ocho motores. La segunda prueba Android usa el servicio Dart/SDK nativo para completar los ocho, recuperar el mismo ID, verificar un resultado único, liberar el bloqueo y consultar el historial profesional. Se repite tras cambiar la actividad a `completed` y `cancelled`. El corte real del transporte local comprueba ausencia de resultado parcial, reconexión y reintentos.

Al terminar se restauró, sin desinstalar ni borrar almacenamiento, el APK exacto anterior del emulador: SHA-256 `279851b9bc319cfff3d64ac5c8e6786e53ad3525b8753dae528ca25f78e40327`. Se volvió a extraer el instalado y coincidió. La aplicación quedó sin iniciar, para no abrir conexiones reales. Esa restauración no incorpora la corrección nueva de mensajes de error; permanece en el código fuente hasta una compilación futura autorizada.

Los casos E2E de concurrencia prueban dos clientes, conflicto entre actividades, recuperación, cierre confirmado, cancelación del cierre y que un reintento antiguo no elimina un bloqueo más reciente. No se simula con estas pruebas un ensayo físico multidispositivo en producción.

No aparecieron advertencias de límite de expresiones/accesos en los registros revisados. Los `PERMISSION_DENIED` de las pruebas negativas son esperados. Esto no es una medición numérica exhaustiva de expresiones ni una garantía sobre cualquier entrada futura.

## 5. Matriz de seguridad y permisos candidatos

Las consultas deben incorporar los filtros de ownership; las reglas no son filtros de resultados. Usuario ajeno incluye otro paciente, otro psicólogo y no autenticado, salvo el propio registro público profesional ya existente.

| Operación | Psicólogo propietario | Niño vinculado | Usuario ajeno |
| --- | --- | --- | --- |
| Leer `users/{uid}` propio | Sí | Sí | No sobre otros |
| Crear perfil `users` infantil / cambiar rol o vínculo | No por cliente | No | No |
| Registro profesional propio | Sí, esquema existente | No cambia un perfil infantil existente | Solo registro propio permitido por diseño |
| Leer/crear metadatos `psychologists/{uid}` propios | Sí | La regla legacy se basa en UID, no exige rol; no concede rol profesional | No sobre otro UID |
| Leer/modificar `children` o `therapies` | Solo propios | No | No |
| Leer actividades | Solo propias | Solo `childId` vinculado y estado `assigned/inProgress` | No |
| Crear/configurar/cancelar actividades | Solo propias y relaciones coherentes | No | No |
| Cambiar tipo, propietario, paciente, terapia o `createdAt` de actividad | No | No | No |
| Borrar físicamente actividades | No | No | No |
| Iniciar sesión + adquirir bloqueo | No | Atómicamente, propia identidad y actividad autorizada | No |
| Leer sesiones/resultados | Solo su ownership profesional | Propio paciente **y** UID creador | No |
| Finalizar/interrumpir sesión | No | Solo su sesión abierta y bloqueo coincidente | No |
| Crear resultado | No | Solo junto al cierre válido, ID igual a sesión, esquema/tipo permitidos | No |
| Modificar/borrar resultados o borrar sesiones | No | No | No |
| Leer bloqueo | No por cliente | `get` de su paciente; `list` prohibido | No |
| Sustituir bloqueo existente | No | No; primero cierre autorizado | No |
| Liberar bloqueo | No | Solo cierre/transición válida de la sesión coincidente | No |

`users.role` no se puede actualizar desde el cliente. Crear un documento de metadatos `psychologists` no elude las comprobaciones de rol de los datos clínicos. No se endureció esta regla legacy para evitar modificar el registro profesional atómico fuera del alcance; cualquier revisión deberá considerar `getAfter()`.

Las reglas candidatas mantienen intactos los bloques existentes de users/psychologists/children/therapies. En activities solo añaden tipo inmutable y borrado físico denegado. Las otras diferencias de permisos son sessions/activityResults/activeExecutionSessions.

El método Motor valida ID, ownership, paciente, terapia, tipo, estado y mapa vacío en cada intento transaccional. Actualiza solo `configuration`, sin `updatedAt`. Las pruebas locales y la reversión protegida son compatibles. No se volvió a ejecutar contra el documento real.

## 6. Persistencia, privacidad y riesgos pendientes

- El primer bloqueo conserva la sesión; misma actividad y mismo UID recuperan el ID. Otra actividad requiere confirmación explícita para interrumpir. No hay sustitución silenciosa.
- Finalización: sesión completed + resultado único + borrado del bloqueo coincidente en una transacción. Interrupción: sesión interrupted + liberación coincidente. Una respuesta ambigua exige reconciliar por ID; no inventar otra sesión ni eliminar resultados.
- Cancelar/finalizar administrativamente una actividad no bloquea el cierre de una sesión ya autorizada ni habilita una ejecución nueva. El tipo no puede cambiar; el documento de actividad se conserva.
- Recuperación tras recrear cliente/proceso recupera **identidad de sesión**, no un checkpoint del avance dentro de cada motor. Las interacciones intermedias pueden repetirse. No existe TTL ni limpieza masiva automática.
- Preview usa adaptadores efímeros al completar/salir/reiniciar; no llama a los servicios reales de las tres colecciones. No se le añadieron escrituras. Esto es evidencia de código/pruebas; no una consulta de todos los documentos reales.
- Las métricas guardan campos descriptivos acotados, no notas clínicas ni texto libre de configuración. No certifican exactitud clínica ni constituyen un mecanismo antifraude frente a un cliente manipulado. La validez semántica completa de la configuración la comprueba el servicio; las reglas no reimplementan todos los validadores de motores.
- Historial: `psychologistId + childId`, orden descendente, páginas de 20 y cursor; comprueba vínculos/fecha/tipo del resultado. Sin datos y errores/permisos tienen cobertura local.
- Los cuatro `count()` son lecturas independientes. Se valida coherencia aritmética y se reintenta una vez ante incoherencia, después se muestra error controlado. Una combinación aritméticamente coherente puede seguir siendo de instantes distintos: no anunciar exactitud transaccional ni usarla como decisión clínica.
- **Política legacy de padres:** children y therapies todavía permiten borrado por su propietario. No se añadieron cascadas ni migraciones. Para la prueba controlada no borrar pacientes/terapias; una política completa de retención de padres/historial requiere decisión posterior antes de ampliar uso.
- El emulador no acredita READY ni aplicación de índices de producción. Falta comprobarlo tras una publicación autorizada. No se observaron consultas que requieran otro índice compuesto en el conjunto revisado.
- Las advertencias de Gradle/native access y futura migración de plugins Kotlin no hicieron fallar Android; son mantenimiento posterior, sin actualizar dependencias aquí.
- La lectura ADC de metadatos prueba acceso de lectura, no garantiza permisos IAM de publicación. La huella CLI verifica lib/package/shim/Node, no todas las dependencias transitivas.

## 7. Integridad original y estado publicado

Se reejecutó el verificador original sin editarlo: 38 archivos rastreados, ocho archivos de respaldo, CLI y referencias congeladas coinciden. Manifiesto original SHA-256: `dfe213b2fbd8a2e9b67bab793ce7e029a60d55f9e5eef49394fb06e7de15c737`.

Consulta real **solo GET de metadatos** el `2026-11-21T06:19:14.254Z`: proyecto `calmatea-4c781`, base `(default)`, región `southamerica-west1`; ruleset `e906613f-fbdc-43c0-abbc-d548cfeeac45`, release del `2026-10-08T18:50:32.162159Z`. Contenido idéntico al respaldo, política de campos idéntica, cero índices compuestos publicados, release estable durante la lectura. Cero documentos de aplicación leídos y cero escrituras. Evidencia: `published-readonly.json`.

No se comprobó el inventario completo de documentos reales ni se ejecutaron pruebas persistentes sobre producción.

## 8. Candidato revisado y hashes SHA-256

Nueva versión: `tools/phase10-release-candidate-2026-11-21/`. Las reglas de persistencia y el índice son idénticos a los congelados; **la reversión es nueva**.

| Archivo | SHA-256 |
| --- | --- |
| Respaldo publicado original | `d3d6661464da65f0101bbc1304e1c452527f57d59216be8ec4e52d8cfe77029e` |
| `candidate/firestore.rules` | `5eb5bc27e86afb3d5509bd6d5ace1beacb1de0f8bf4106c3b558434a0afb089f` |
| `candidate/firestore.indexes.json` | `0851e25b02ee6d4084a3f0b2836e298bb96b3d3cd0ac8a877ab135b2a02480d7` |
| `rollback/firestore.rules` protegido | `2f0488588b40bdf9965d528f79ae38198f6887001e7824a4f8528287f8a2f6bb` |
| `firebase.rules.json` | `27e1a8029e87cf948e9ab99c10012183db85cae6c5a5ad16db685db8ec141216` |
| `firebase.indexes.json` | `2bf6e43d35265545a039300f3d76fa6886b864a2ee9ff01be43d99d56f3ff717` |
| `firebase.rollback.json` | `59a6cf881d1851e03f94e63e5a43011f206927e236e49cc4e5583121f35186e4` |

Las tres configuraciones apuntan explícitamente a `(default)`, usan rutas relativas al nuevo paquete y no contienen otros servicios ni hooks. El manifiesto nuevo fija también fuentes modificadas, pruebas y evidencias.

Índice único previsto: colección `sessions`, scope `COLLECTION`, `psychologistId ASC`, `childId ASC`, `startedAt DESC`. No hay fieldOverrides.

CLI verificada: Firebase `15.32.1`, Node `v22.19.0`; huella del árbol lib/package `0b9b7aa642661ceaeae23550a21cf22bed5f510a91534072f7e2eccced4d50dc` (885 archivos). El verificador original comprueba también ejecutable/shim y sus hashes contra el manifiesto congelado.

## 9. Plan exacto — preparado, NO ejecutado

Ejecutar desde `C:\TEA` solo después de autorización expresa independiente. No usar los comandos históricos de reversión del paquete original.

### Revalidar y publicar exclusivamente el índice

```powershell
node tools/phase10-preflight-2026-11-01/verify-local.cjs
node tools/phase10-release-candidate-2026-11-21/verify-local.cjs
node tools/phase10-release-candidate-2026-11-21/read-published.cjs --preflight
firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-release-candidate-2026-11-21/firebase.indexes.json --only firestore:indexes --non-interactive
node tools/phase10-release-candidate-2026-11-21/read-published.cjs --ready
```

Cada paso debe terminar con código 0 antes de continuar. `--ready` exige exactamente el índice aprobado en READY y las reglas anteriores aún intactas. Si sigue CREATING, repetir únicamente la consulta de lectura; si cambia el inventario, las políticas de campos o la release, detener y revisar. No eliminar índices no previstos ni usar `--force`.

### Publicar exclusivamente reglas y verificar

```powershell
firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-release-candidate-2026-11-21/firebase.rules.json --only firestore:rules --non-interactive
node tools/phase10-release-candidate-2026-11-21/read-published.cjs --candidate
```

`--candidate` exige hash candidato, índice exacto READY, proyecto/base correctos y política de campos conservada. La comprobación de permisos funcionales requiere además el ensayo autorizado; un hash no sustituye esas pruebas.

### Activación gradual y prueba autorizada

1. Mantener clientes normales en Preview mientras se verifica backend. No cambiar builds release.
2. Con otra autorización, ejecutar Debug exclusivamente en `Medium_Phone_API_37.0`, Firebase real, `USE_FIREBASE_EMULATORS=false`, `ENABLE_ACTIVITY_EXECUTION=true`, `ENABLE_ACTIVITY_PREVIEW=false`; historial y métricas inicialmente false.
3. Usar cuentas existentes con login manual y paciente ficticio autorizado, sin crear cuentas/pacientes/terapias. Autorizar explícitamente la creación esperada de sesiones/resultados/bloqueos antes de probar.
4. Probar primero un motor, confirmar desde servidor resultado único/cierre/bloqueo ausente; después los ocho, conflicto/recuperación/reintento y cancelación durante ejecución solo si se autoriza modificar la actividad.
5. Habilitar historial y métricas por separado con autorización y verificar solo ownership propio, paginación y comportamiento de errores. Las pruebas negativas usarán datos y cuentas expresamente autorizados; nunca datos de otros pacientes por exploración.
6. Detener si hay permission-denied inesperado, duplicado, bloqueo incongruente, falta de índice o exposición de contenido. No corregir datos reales automáticamente.

### Recuperación sin borrar datos

1. Detener nuevos inicios y retirar la compilación persistente controlada; restaurar Preview con ejecución/historial/métricas false. Un flag en otra compilación no revoca clientes ya distribuidos.
2. Si es seguro y está autorizado, cerrar sesiones controladas antes de revocar permisos. Ante riesgo de seguridad, priorizar revocación; conservar sesiones/resultados/bloqueos para diagnóstico.
3. Con autorización separada de publicación:

```powershell
node tools/phase10-release-candidate-2026-11-21/verify-local.cjs
firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-release-candidate-2026-11-21/firebase.rollback.json --only firestore:rules --non-interactive
node tools/phase10-release-candidate-2026-11-21/read-published.cjs --rollback
```

La reversión mantiene tipo inmutable y borrado físico denegado; revoca acceso cliente a sesiones/resultados/bloqueos. Conserva documentos e índice. Una sesión abierta ya no podrá cerrarse por cliente mientras la reversión esté vigente: requerirá revisión y reactivación autorizadas, no borrado masivo ni alteración improvisada. El verificador rechaza expresamente el respaldo histórico como reversión válida de este candidato.

## 10. Criterios para cerrar FASE 10

- Autorización explícita de backend y, por separado, de activación/ensayo persistente real.
- Índice READY y reglas publicadas con hashes aprobados, sin cambios inesperados.
- Ocho motores persistentes con cuentas reales existentes: sesión válida, un resultado por sesión, métricas propias, bloqueo liberado y lectura profesional correcta.
- Conflicto, recuperación/reinicio, caída de red y reintento sin duplicados comprobados en el ensayo controlado, distinguiendo recuperación de sesión de progreso de motor.
- Aislamiento entre pacientes/profesionales, privacidad y retirada por cancelación sin perder historial.
- Historial y métricas habilitados gradualmente, errores visibles y limitación de count documentada.
- Preview sigue sin escrituras; reversión protegida disponible e inventario de sesiones controladas reconciliado.
- Confirmación del usuario tras la validación real. Hasta entonces **FASE 10 permanece abierta**.
