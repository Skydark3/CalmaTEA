# CalmaTEA FASE 10 Etapa B revisión previa de reglas

**ETAPA B BLOQUEADA antes de publicar.** El candidato autorizado conserva una política de borrado de pacientes/terapias que permite documentos huérfanos, pérdida de acceso al historial y una desvinculación insegura si se reutiliza explícitamente un ID borrado. Son condiciones bloqueantes según la autorización de esta etapa.

No se ejecutó ningún despliegue ni reversión. No se modificaron documentos reales, índices, flags, código Flutter ni paquetes congelados. No se ejecutó Etapa C ni FASE 11. FASE 10 permanece abierta.

## 1 Fecha y alcance

21/11/2026, America/Bogota (UTC−05:00).

- Preflight de metadatos: `2026-11-21T18:32:04.706Z` / 13:32:04 local.
- Pruebas finales de padres: terminadas el 21/11, aproximadamente 13:39:25 local.
- Segunda verificación de metadatos: `2026-11-21T18:38:24.640Z` / 13:38:24 local, posterior al recorrido completo de reglas/E2E y anterior a la repetición aislada de los diagnósticos de padres.
- Proyecto confirmado: `calmatea-4c781`, base `(default)`, `southamerica-west1`.
- Toda escritura de prueba se limitó a fixtures en `demo-calmatea-local`, con Auth/Firestore Emulator y hosts loopback verificados.

## 2 Archivos inspeccionados

- Informe, manifiesto, verificadores, reglas, índices y configuraciones de `tools/phase10-release-candidate-2026-11-21/`; manifiestos/respaldo de `tools/phase10-preflight-2026-11-01/`.
- Manifiesto y evidencias completas de `tools/phase10-stage-a-index-deployment/`.
- `firestore.rules`, `firestore.indexes.json`; bloques de children, therapies, activities, sessions, activityResults y activeExecutionSessions.
- `lib/services/child_service.dart`, `therapy_service.dart`, `activity_service.dart`, `child_activity_service.dart`, `activity_execution_session_service.dart`, `patient_activity_history_service.dart`.
- `lib/models/child_model.dart`, `therapy_model.dart`; referencias persistidas de actividades, sesiones y resultados.
- Pantallas de detalle de paciente/terapia, navegación al historial y acción profesional de borrado del paciente.
- `lib/core/config/phase10_feature_flags.dart`; pruebas Motor/historial y ejecutores de reglas/E2E/reversión.

## 3 Integridad y hashes comprobados

Los verificadores original y revisado pasaron antes y después de las pruebas. Coinciden los 38 archivos rastreados y ocho archivos de respaldo originales. También coinciden los 13 archivos del manifiesto de evidencias de Etapa A.

| Artefacto | SHA-256 |
| --- | --- |
| Manifiesto original | `dfe213b2fbd8a2e9b67bab793ce7e029a60d55f9e5eef49394fb06e7de15c737` |
| Manifiesto RC 21/11 | `fb16d9ae725df294281f1a820cfcbdb509dd9705d9b4776948dd6162f88cd90c` |
| Candidato exacto de reglas, NO publicado | `5eb5bc27e86afb3d5509bd6d5ace1beacb1de0f8bf4106c3b558434a0afb089f` |
| Índices candidatos | `0851e25b02ee6d4084a3f0b2836e298bb96b3d3cd0ac8a877ab135b2a02480d7` |
| Reversión protegida actual | `2f0488588b40bdf9965d528f79ae38198f6887001e7824a4f8528287f8a2f6bb` |
| Reglas publicadas/respaldo | `d3d6661464da65f0101bbc1304e1c452527f57d59216be8ec4e52d8cfe77029e` |
| Configuración de publicación de reglas | `27e1a8029e87cf948e9ab99c10012183db85cae6c5a5ad16db685db8ec141216` |

`firebase.rules.json` apunta exclusivamente a `(default)` y `candidate/firestore.rules`, sin hooks ni otros servicios. Se inspeccionó, pero no se utilizó para desplegar.

## 4 Resultado del preflight de producción

**PASS técnico de hashes y metadatos; no implica autorización efectiva de publicación sin superar la evaluación de integridad.**

- Ruleset publicado: `projects/calmatea-4c781/rulesets/e906613f-fbdc-43c0-abbc-d548cfeeac45`.
- Publicación: `projects/calmatea-4c781/releases/cloud.firestore`.
- Última actualización: `2026-10-08T18:50:32.162159Z`.
- Fuente exacta y hash coincidentes con el respaldo, release estable durante cada lectura.
- Índice `CICAgOjXh4EK`: **READY**, colección sessions, scope COLLECTION, psychologistId ASC, childId ASC, startedAt DESC y `__name__ DESC` automático.
- Inventario: un índice antes y después, mismo recurso y definición; ninguno creado/eliminado durante Etapa B. Políticas de campos idénticas al respaldo.

Las llamadas reales fueron exclusivamente GET de metadatos mediante ADC. No se consultaron documentos de aplicación ni se usaron cuentas infantiles/profesionales reales para los ensayos.

## 5 Causa exacta y evaluación de eliminación

### Borrado de paciente

`ChildService.deleteChild()` busca un documento propio y llama a `document.reference.delete()` (`lib/services/child_service.dart:81`). La regla de children permite delete por rol/propietario (`firestore.rules:104`), sin comprobar terapias, actividades, sesiones, resultados ni bloqueo activo.

Se comprobó en el emulador que el borrado se confirma incluso con sesiones/resultados existentes o una sesión abierta. Firestore conserva los documentos independientes que contienen ese childId: no hay cascada ni cierre automático.

La consulta de pacientes propios deja de devolver el paciente. El GET directo de `children/{childId}` devuelve **permission-denied**, no un snapshot con `exists=false`, porque el predicado de ownership necesita `resource.data.psychologistId` de un recurso ya inexistente.

`PatientActivityHistoryService._verifyProfessionalAndChild()` ejecuta precisamente ese GET antes de cargar el historial (`lib/services/patient_activity_history_service.dart:221`). Por tanto, se pierde el acceso por el flujo normal de paciente/historial, aunque las consultas raw de sesiones y resultados sigan autorizadas para su propietario. Esta conclusión combina la lectura nativa de reglas en Emulator con el código Dart; no se ejecutó el servicio Dart contra Emulator en este ensayo nuevo.

### Borrado de terapia

`TherapyService.deleteTherapy()` también termina en un delete físico (`lib/services/therapy_service.dart:93`). La regla solo comprueba rol y propietario (`firestore.rules:179`). Se conservan actividades, sesiones y resultados con un therapyId inexistente.

La edición/cancelación de la actividad queda bloqueada por `relatedTherapyBelongsToPsychologist()` y `activityMatchesRelatedTherapy()`, que exigen la terapia que acaba de borrarse (`firestore.rules:211`, `:279`). Se reprodujo **permission-denied** al intentar cambiar la actividad a cancelled. El historial raw sigue disponible cuando el paciente permanece; la terapia desaparece de la navegación y las referencias quedan huérfanas.

### Ejecuciones, bloqueos y concurrencia

El listado infantil y su regla solo comprueban vínculo childId y status assigned/inProgress; no la existencia del paciente o de la terapia. El inicio de sesión valida la actividad y el perfil, pero no esos padres. Se reprodujeron nuevos inicios legítimos según las reglas actuales después de borrar cualquiera de los dos padres.

El borrado no libera el bloqueo ni cambia la sesión. **No se observó un bloqueo permanentemente imposible de cerrar:** el niño autorizado aún puede completar o interrumpir y liberar su bloqueo. El problema es conservar una ejecución viva y autorizaciones que han perdido su padre, junto con pérdida de navegación/historial.

Se probaron dos operaciones concurrentes reales, borrado de padre e inicio de sesión: ambas confirmaron. También se reprodujo un intercalado determinista: consultar cero sesiones → iniciar sesión → borrar paciente. Un check previo en la UI/servicio no es una protección suficiente.

### Privacidad si se reutiliza explícitamente un ID borrado

Con fixtures aislados se borró el paciente y otro psicólogo creó un paciente distinto **usando deliberadamente el mismo ID**, con su terapia y actividad propias. La cuenta infantil anterior conservó el childId de su perfil inmutable y pudo leer la nueva actividad, tanto por GET como mediante la consulta real equivalente al listado infantil.

La condición exacta es la reutilización explícita de identidad documental; no se trata de una colisión aleatoria de auto-IDs ni de un acceso observado en producción. Sin reutilizar IDs, las pruebas mantuvieron denegado el acceso de psicólogos/niños ajenos a sesiones y resultados. Este escenario confirma que la eliminación deja vínculos de autorización reutilizables.

### Cancelación sin borrar

Con los padres conservados, cancelar una actividad permite cerrar su sesión ya iniciada, conserva resultado único/historial y deniega nuevos inicios. Es el contraste positivo, no una reparación automática de padres ya borrados.

## 6 Matriz relevante bajo el candidato exacto en Emulator

| Operación | Psicólogo propietario | Niño vinculado | Tercero |
| --- | --- | --- | --- |
| Borrar paciente o terapia con dependencias | **Permitido: riesgo** | Denegado | Denegado |
| Borrar durante sesión activa | **Permitido: riesgo** | Denegado | Denegado |
| Leer/cancelar actividad existente con padres conservados | Permitido | Solo lectura assigned/inProgress | Denegado |
| Cancelar actividad cuya terapia fue borrada | **Denegado: riesgo operativo** | Denegado | Denegado |
| Cambiar tipo o borrar físicamente actividad | Denegado | Denegado | Denegado |
| Iniciar sobre actividad assigned con padre borrado | No crea sesiones | **Permitido: riesgo** | Denegado |
| Cerrar sesión propia y liberar bloqueo coincidente | No por cliente | Permitido atómicamente | Denegado |
| Leer sesiones/resultados huérfanos, sin reutilizar IDs | Solo propietario guardado | Solo paciente y UID creador | Denegado |
| Duplicar/modificar/borrar resultado | Denegado | Denegado | Denegado |
| Leer actividad de un nuevo paciente tras reutilizar su ID borrado | Nuevo propietario | **El vínculo infantil antiguo también accede: riesgo** | Otros IDs siguen denegados |

Esta matriz describe las reglas candidatas en pruebas locales; **no significa que se hayan publicado** los permisos de persistencia en Firebase real. Los permisos de borrado de padres se heredan de las reglas anteriores, no son una nueva ampliación del candidato.

## 7 Pruebas ejecutadas y resultados

| Prueba actual | Resultado | Interpretación |
| --- | --- | --- |
| Diagnósticos nuevos de integridad de padres | 15/15 reproducidos | Los casos marcados CONFIRMED RISK son bloqueantes, no evidencia de seguridad |
| Reglas candidatas existentes | 32/32 | Roles, ownership, atomicidad, resultados y activities |
| Reversión protegida | 8/8 | Protecciones de activities y revocación de las tres colecciones |
| E2E de bloqueo/recuperación y cierre tras cambio de estado | 17/17 | Incluye los ocho tipos, completed/cancelled y reintentos |
| E2E de historial profesional | 1/1 | Ownership, orden acotado e integridad sesión/resultado |
| Flutter focalizado Motor e historial | 60/60 | 35 transaccionales Motor + 25 de historial/detalle |

La suite Flutter completa, Analyze y Android **no se repitieron**: no cambió código de aplicación y esta revisión justificaba pruebas focalizadas. Los 546/546 y Android 2/2 del RC son evidencia anterior, no ejecuciones nuevas de esta etapa.

Primer intento del instrumento de diagnóstico: 10/14 pasaron; cuatro fallaron porque esperaban `exists=false` al leer un padre borrado. Se investigó la respuesta real permission-denied, se corrigió únicamente el instrumento y se conservaron sus logs. La ejecución final completa pasó; después se repitieron solo los 15 diagnósticos con supportLevel de tipo String conforme a ChildModel y se precisó la etiqueta de privacidad en las observaciones. No se debilitaron reglas para obtener resultados verdes.

No aparecieron advertencias de límites de expresiones/accesos en los registros revisados. Los permisos denegados esperados de los casos negativos y del GET de un padre borrado no son advertencias de límite; no se midió un máximo numérico exacto.

Comandos principales realmente ejecutados:

```powershell
node tools/phase10-stage-b-rules-deployment/preflight.cjs --before
firebase.cmd emulators:exec --project demo-calmatea-local --config firebase.phase10-final-local.json --only auth,firestore 'node tools/phase10-stage-b-rules-deployment/run-emulator-audit.cjs'
flutter test --no-pub test/activity_motor_configuration_transaction_test.dart test/features/psychologist/patient_activity_history_screen_test.dart --reporter expanded
node tools/phase10-stage-b-rules-deployment/preflight.cjs --after-audit
firebase.cmd emulators:exec --project demo-calmatea-local --config firebase.phase10-final-local.json --only auth,firestore 'node tools/phase10-stage-b-rules-deployment/run-emulator-audit.cjs --parents-only'
```

Los logs están guardados junto al informe. Todo fixture se creó/borró exclusivamente en el emulador y ambos procesos emuladores finalizaron.

## 8 Publicación y comparación antes y después

**Comando de publicación efectivamente ejecutado: ninguno.** No se llegó a la tarea de publicación por el bloqueo confirmado en Tarea 2. No hubo respuesta de publicación ambigua ni reintentos.

No existe un ruleset o release nuevo de esta operación. Antes y después siguen el ruleset y release de la sección 4, con hash `d3d666...77029e`; el candidato `5eb5bc...fb089f` no está publicado. El índice de Etapa A continúa READY y el inventario no cambió.

Las comprobaciones funcionales de cuentas reales posteriores a una publicación **no se realizaron**, porque no hubo publicación. No se declara validado un nuevo login profesional/infantil, Preview runtime ni persistencia real con estos ensayos locales. Las únicas comprobaciones reales nuevas fueron metadatos GET.

## 9 Estado de los flags y Preview

Los archivos de flags, ChildShell y main conservaron sus hashes congelados. No se activó ENABLE_ACTIVITY_EXECUTION, ENABLE_EXECUTION_HISTORY ni ENABLE_EXECUTION_METRICS, ni se generó/instaló un APK. Los valores por defecto siguen false y no se tocó la separación de Preview efímero.

No se alteró el acceso actualmente disponible, porque no se publicó backend ni se modificó la app. No se certificaron por inspección los flags de todos los binarios instalados; se conservó el estado confirmado por el usuario.

## 10 Reversión protegida revisada

El artefacto actual con hash `2f0488...2f6bb` sigue coincidiendo y pasó sus ocho pruebas. Conserva tipo inmutable y borrado físico denegado de activities; niega lectura/escritura cliente de sessions, activityResults y activeExecutionSessions sin eliminar documentos. El índice puede mantenerse.

Una reversión impediría también cerrar sesiones o consultar historial persistente mientras esté vigente. Antes de una reversión autorizada, retirar el cliente persistente y detener nuevos inicios; reconciliar sesiones controladas solo si es seguro y existe autorización. Nunca borrar resultados o bloqueos masivamente para recuperarse.

**Limitación nueva importante:** esta reversión conserva los mismos permisos legacy de borrado de children/therapies. Es válida para la revocación de persistencia que documenta el RC, pero no soluciona los riesgos recién confirmados. Un candidato que endurezca padres deberá tener su propia reversión que preserve también ese endurecimiento.

No se necesita revertir ahora: no se publicó nada en Etapa B. Publicar cualquier reversión requiere autorización independiente y verificación posterior de hash/reglas/índice.

## 11 Corrección mínima propuesta para revisión independiente

No implementada ni incluida silenciosamente en el candidato autorizado:

1. En **otro candidato**, denegar el borrado físico cliente de children y therapies (`allow delete: if false` en ambos bloques). Es una política conservadora y sin nuevas colecciones, índices ni migraciones; impide nuevas orfandades y reutilización del ID por borrado cliente.
2. Mantener las firmas de los servicios pero rechazar el borrado con mensaje controlado, y adaptar la acción de UI para no prometer eliminación. La confirmación actual no protege dependencias. Esta retirada funcional debe aprobarse explícitamente.
3. Conservar la retirada de actividades mediante cancelled; conservar terapias con paused/completed según su política existente. No inventar cancelled para TherapyStatus ni un estado de archivado para ChildModel.
4. Para posibles huérfanos preexistentes, plantear por separado una auditoría de solo lectura autorizada. Si se quiere cerrar también esa superficie, validar existencia/ownership de ambos padres **al iniciar** sesiones, mediante comprobaciones internas de reglas, sin conceder lectura clínica al niño ni bloquear el cierre de sesiones ya autorizadas. No aplicar reparaciones o migraciones automáticas.
5. Preparar una nueva reversión que mantenga protecciones de activities **y padres**. Recalcular hashes, revisar presupuesto de reglas y solicitar autorización del nuevo candidato.

Un check previo de dependencias seguido de delete no basta frente a concurrencia, como muestran las pruebas. Permitir borrado selectivo fiable exige diseñar referencias/contadores/servidor u otra coordinación atómica: sería una alternativa de mayor alcance y no se implementó. El archivado lógico también exige una política de esquema, visibilidad e inicio de ejecución y debe decidirse por separado.

Pruebas de aceptación de la corrección propuesta: denegar delete de padres con/sin sesiones y en carrera con start; conservar creación/edición y ownership; impedir la reutilización de la identidad; conservar historiales y métricas; mantener cancelación/cierres de sesiones autorizadas y resultado único; verificar padres huérfanos según la política elegida; reejecutar roles, ocho motores y reversión actualizada, sin advertencias de límites.

## 12 Evidencias, riesgos restantes y siguiente decisión

Evidencias: preflight-before.json, preflight-after-audit.json, parent-integrity-observations.json, parent-integrity-final.log, emulator-audit.log (primer intento), emulator-audit-final.log, flutter-focused.log, results.json y manifiesto SHA-256 de esta carpeta. Solo se añadieron instrumentos de auditoría/pruebas y estos documentos; no se crearon reglas alternativas.

El bloqueo invalida usar el dictamen previo APTO como aprobación incondicional de despliegue: la evaluación obligatoria de padres ahora aporta evidencia concreta de integridad y privacidad pendiente. No es una incidencia de una publicación nueva ni una afirmación de explotación sobre datos reales.

Recomendación: revisar y autorizar una política de retención y un **nuevo candidato**, probarlo y solicitar después autorización de publicación. Hasta entonces evitar borrar pacientes/terapias existentes. No activar persistencia, historial ni métricas, no ejecutar Etapa C y no cerrar FASE 10.
