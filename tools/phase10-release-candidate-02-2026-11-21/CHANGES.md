# Cambios locales de CalmaTEA RC2

## Causas corregidas

RC1 permitía borrar padres sin coordinación, dejando historial sin paciente navegable y actividades sin terapia administrable. El inicio infantil solo verificaba una parte del grafo. La autorización basada exclusivamente en childId permitía que una cuenta antigua accediera a un documento de otro propietario si se reutilizaba deliberadamente el ID borrado. Un chequeo de cero sesiones anterior al borrado no impedía la carrera con un inicio.

RC2 prohíbe el borrado físico cliente y conserva identidad e historial mediante archivo/estados existentes. Añade anclas de propietario/generación, validación del grafo y disponibilidad solamente al iniciar; el cierre legítimo sigue permitido. Añade recuperación visible y confirmada cuando la actividad deja de aparecer en la lista.

## Archivos de aplicación modificados

- `firestore.rules`: archivo, identidad, scopes mínimos y referencias de actividades/sesiones/resultados/bloqueos; prohibición de borrado de padres; createdAt servidor e inmutable para pacientes.
- `lib/models/child_model.dart`: isArchived opcional, valor histórico false, serialización y validación sin Firebase.
- `lib/models/user_model.dart`: linkedPsychologistId, linkedChildCreatedAt y comprobación estructural hasVerifiedChildBinding, sin Firebase.
- `lib/services/auth_service.dart`: conversión del Timestamp de vínculo dentro del servicio.
- `lib/services/child_service.dart`: creación con archivo false, archivo/reactivación limitada, delete sin red y retirada de logs identificadores.
- `lib/services/therapy_service.dart`: create/update atómicos con scope de acceso; delete sin red; creación impedida para paciente archivado.
- `lib/services/activity_service.dart`: creación requiere paciente y terapia disponibles; conserva el método transaccional Motor de actualización exclusiva de configuration.
- `lib/services/child_activity_service.dart`: consultas acotadas por propietario/paciente/terapia y estado; cancelación de suscripciones; autorización fresca de Preview, de solo lectura.
- `lib/services/activity_execution_session_service.dart`: exige vínculo verificado, recupera bloqueo/sesión propios mediante stream de lectura; preserva las transacciones de inicio/cierre y reintentos.
- `lib/features/auth/presentation/auth_gate.dart`: falla de forma controlada para perfiles antiguos sin anclas; solo construye recuperación persistente con su flag y autorización Preview con el suyo.
- `lib/features/child/child_shell.dart` y `lib/features/child/activities/child_activities_screen.dart`: aviso de sesión pendiente independiente de la lista, confirmación antes de interrumpir y protección de cargas/errores/dispose.
- `lib/features/psychologist/patients/presentation/patient_detail_screen.dart`: sustituye Eliminar por Archivar/Reactivar y conserva navegación e historial; desactiva asignar terapia al archivar.
- `lib/features/psychologist/patients/presentation/edit_patient_screen.dart`: conserva isArchived en el modelo devuelto tras editar, evitando una falsa reactivación visual.
- `lib/features/psychologist/patients/presentation/widgets/patient_card.dart`: etiqueta Archivado.
- `lib/features/psychologist/patients/presentation/patients_screen.dart`: retira log de identificador profesional.
- `lib/features/psychologist/therapies/presentation/therapy_detail_screen.dart`: impide crear actividades si paciente/terapia no están disponibles y explica desactivación con conservación de historial.
- `lib/features/psychologist/therapies/presentation/edit_therapy_screen.dart`: explica las consecuencias de Pausada/Finalizada.
- `functions/src/index.ts`: prepara las anclas en aprovisionamientos futuros; no desplegado ni invocado. No sustituye la preparación autorizada de perfiles existentes.

El build local también regeneró las salidas JavaScript y source maps de `functions/lib/`; son artefactos compilados, no un despliegue.

No se modificaron los controladores de los ocho motores, los adaptadores efímeros, las fórmulas de métricas, los servicios de historial, los flags, main.dart ni la selección de Firebase.

## Pruebas y herramientas

- Nuevo `test/rc02_integrity_test.dart`: 13 comprobaciones de modelo, identidad, bloqueo de deletes, AuthGate, recuperación y Preview sin persistencia.
- `test/auth_gate_profile_resolver_test.dart`: fixture infantil legítimo incluye las nuevas anclas; conserva el caso inválido.
- `integration_test/activity_session_status_change_checks.dart`: extiende el caso nativo con archivo, recuperación, desactivación de terapia, consulta infantil y corrección Motor exclusiva de configuration; pendiente de ejecución Android por el bloqueo de arranque documentado.
- Nuevo `firestore-rules-test/rc02-fixtures.js`: preparación aislada de fixtures. Las credenciales de usuario ejecutan las aserciones de permisos; el bypass de reglas solo prepara datos ficticios.
- `firestore-rules-test/rules.test.js`, `seed-emulator.js`, los ocho archivos de motor `*.e2e.test.js`, `professional-history.e2e.test.js`, `execution-metrics.e2e.test.js` y `phase-10-integral.e2e.test.js`: fixtures/vínculos y consultas adaptados al contrato de seguridad. No se eliminan pruebas negativas ni se reducen comprobaciones para obtener verde.
- Esta carpeta: snapshots candidato/rollback, configuraciones exclusivamente Firestore, verificador SHA/proyección, lector futuro de metadatos, consultas/regresiones/reversión y evidencias de ejecución.

Los paquetes congelados anteriores permanecen intactos. Sus manifiestos también fijaban algunos archivos vivos que RC2 cambia legítimamente: el nuevo verificador distingue explícitamente esa deriva autorizada de cualquier cambio en artefactos históricos. No modifica ni falsea sus verificadores anteriores.

## Diferencias de esquema y consultas

El archivo del paciente usa `isArchived` opcional; su ausencia histórica significa false. La identidad infantil requiere dos campos nuevos de confianza y scopes no clínicos por terapia. No hay nuevo ActivityStatus, colecciones de resultados alternativas ni migración automática. `sessions`, `activityResults` y `activeExecutionSessions` conservan sus esquemas y claves actuales.

No se cambia el archivo de índices ni el índice aprobado. La consulta de historial sigue usando sessions: psychologistId ASC, childId ASC, startedAt DESC. Las nuevas consultas infantiles añaden igualdades; Emulator no certifica índices de producción. Cualquier índice adicional deberá justificarse con metadatos/error real y otra autorización, nunca inventarse o desplegarse aquí.
