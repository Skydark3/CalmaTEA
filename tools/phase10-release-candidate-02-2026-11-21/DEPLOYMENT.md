# Preparación y reversión de CalmaTEA RC2

## Decisión previa

NO ejecutar los comandos de publicación en el estado actual. RC2 requiere preparación de compatibilidad de perfiles infantiles y scopes existentes, más la repetición Android pendiente. Esta intervención no autoriza ninguna escritura real.

Un perfil antiguo que solo contiene childId no aporta información suficiente para distinguir a su paciente original de un ID reutilizado. No se implementa una excepción permisiva. El acceso falla de forma controlada hasta verificar y preparar el vínculo. No es seguro publicar solo las reglas dejando esa dependencia pendiente.

## Preparación real que requiere autorización separada

1. Con una autorización específica, inventariar en solo lectura los perfiles infantiles existentes y verificar manualmente paciente original, propietario y Timestamp createdAt. No inferir legitimidad solo por coincidir childId. Si falta createdAt fiable o existen referencias huérfanas/inconsistentes, detener ese caso y presentar alternativas.
2. Definir y revisar una lista exacta de escrituras, con precondiciones de concurrencia y respaldo. Para cada vínculo autorizado, añadir exclusivamente `linkedPsychologistId` y una copia exacta de `children/{childId}.createdAt` como Timestamp en `linkedChildCreatedAt`. No regenerar la fecha ni convertirla a una fecha ISO que pierda precisión. Conservar UID, rol, childId y datos clínicos.
3. Preparar primero los scopes de todas las terapias legítimas existentes: `children/{childId}/therapyAccess/{therapyId}` con solo childId, therapyId, psychologistId e isActive derivado de status active. No añadir nombres, notas ni datos clínicos. Verificar la coherencia antes de habilitar el vínculo; un paciente aún sin scopes no debe presentarse como validado con cero actividades.
4. No ejecutar automáticamente esta preparación ni introducir un escritor de producción en las pruebas. Tampoco restaurar padres borrados, cerrar sesiones o limpiar bloqueos por inferencia.
5. Repetir los casos de perfiles antiguos preparados en Emulator y después una comprobación real limitada y autorizada. Para altas futuras, decidir por separado el mecanismo administrativo/aprovisionamiento. La Function modificada localmente no está desplegada; no requiere ni autoriza activar Blaze en esta tarea.

## Secuencia propuesta de publicación

Después de resolver los bloqueos, solicitar una nueva autorización de Etapa B para los hashes exactos de RC2. Usar clientes compatibles con las transacciones de terapia/scope; los clientes antiguos no podrán actualizar terapias sin mantener el scope. Preparar una ventana controlada sin nuevas asignaciones ni ejecuciones y comunicar esa incompatibilidad.

1. Ejecutar `node tools/phase10-release-candidate-02-2026-11-21/verify-local.cjs` y repetir las pruebas finales afectadas. No reconstruir el paquete sin renovar su manifiesto y revisión.
2. Consultar exclusivamente metadatos mediante `node tools/phase10-release-candidate-02-2026-11-21/read-published.cjs --ready`. Exige proyecto/base correctos, reglas anteriores exactas, políticas de campos intactas y el mismo recurso sessions/CICAgOjXh4EK en READY. Cualquier deriva obliga a detenerse y revisar.
3. Con aprobación independiente, completar y verificar la preparación real limitada descrita arriba. No publicarla como una migración masiva implícita en este despliegue.
4. Publicar solamente reglas, con autorización expresa:

```powershell
firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-release-candidate-02-2026-11-21/firebase.rules.json --only firestore:rules --non-interactive
node tools/phase10-release-candidate-02-2026-11-21/read-published.cjs --candidate
```

No usar firebase.json raíz para este procedimiento: contiene configuración de Functions con hooks. El archivo dedicado de RC2 no tiene hooks, Functions ni índices. No volver a crear ni modificar el índice READY.

5. Distribuir únicamente el cliente Debug compatible al emulador PC, inicialmente Preview. Login manual con cuentas existentes, sin secretos en scripts; verificar listado, apertura, archivo/reactivación, terapia y cancelación según operaciones expresamente autorizadas.
6. Solicitar otra autorización para activar ejecución persistente y escribir un inventario exacto de sesiones/resultados/bloqueos del paciente ficticio. Después habilitar historial y métricas por separado. No modificar flags de producción como parte del despliegue de reglas.
7. Confirmar los ocho motores, identidad, cierre atómico, reintento, concurrencia, archivo durante sesión, recuperación, historial y métricas. Distinguir recuperación del ID de sesión de restauración del progreso interno del motor.

## Reversión protegida

Ante exposición, duplicación, bloqueo inconsistente o errores de permisos no previstos, detener nuevos inicios y retirar la compilación persistente controlada. Un flag en otra compilación no revoca clientes ya instalados. Si es seguro y está autorizado, cerrar las sesiones de la prueba antes de revocar permisos; si hay riesgo de seguridad, revocar primero y conservar evidencia.

Con autorización separada, publicar únicamente la reversión RC2:

```powershell
node tools/phase10-release-candidate-02-2026-11-21/verify-local.cjs
firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-release-candidate-02-2026-11-21/firebase.rollback.json --only firestore:rules --non-interactive
node tools/phase10-release-candidate-02-2026-11-21/read-published.cjs --rollback
```

Conserva anclas, scopes, archivo, denegación de borrado y tipo inmutable. Revoca completamente el acceso cliente a las tres colecciones de FASE 10; no elimina ni modifica sus datos y no toca el índice. Las sesiones que queden abiertas no podrán cerrarse desde cliente mientras esté vigente: requieren revisión y reactivación autorizadas. No volver al respaldo anterior como rollback, porque reintroduciría los defectos de integridad y privacidad.

## Eliminación definitiva legítima

El archivo no equivale a eliminación definitiva. Una solicitud legítima requiere un procedimiento administrativo separado: verificar identidad/autoridad y obligaciones de conservación, identificar dependencias y copias, revocar vínculos, coordinar ejecuciones, respaldar lo permitido, definir anonimización o eliminación consistente y verificar el resultado. No se ha implementado cascada, TTL, borrado masivo ni servidor de limpieza. Se deberá aprobar su diseño antes de actuar sobre datos reales.
