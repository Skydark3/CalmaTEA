# Permisos de CalmaTEA RC2

Esta matriz describe las reglas candidatas, no los permisos publicados. La autorización infantil exige rol `child`, UID autenticado, `childId`, propietario anclado y coincidencia exacta del Timestamp de creación del paciente. Las reglas consultan las referencias; la UI y los flags no conceden permisos.

| Recurso | Profesional propietario | Niño correctamente vinculado | Usuario ajeno |
| --- | --- | --- | --- |
| users | Leer su perfil; crear solamente perfil propio psychologist con campos admitidos | Leer solamente su perfil | Denegado |
| psychologists | Leer/crear su documento propio | Denegado | Denegado |
| children | Crear con createdAt servidor, leer, editar y archivar/reactivar; propietario y createdAt inmutables | Sin lectura clínica directa | Denegado |
| therapies | Crear/editar con paciente propio y scope coherente; leer propias; desactivar mediante estados existentes | Sin lectura clínica directa | Denegado |
| children/childId/therapyAccess | Crear/actualizar metadatos coherentes con getAfter de la terapia; leer los propios | Leer los scopes de su paciente verificado, sin nombres ni notas | Denegado |
| activities | Crear con padres activos, referencias propias y configuration versión 1; editar respetando tipo/identidades; retirar mediante cancelled | Leer solamente assigned/inProgress con padres activos y referencias verificadas | Denegado |
| sessions | Leer propias, sin crear ni cerrar sesiones infantiles por suplantación | Iniciar atómicamente con bloqueo; leer propias coherentes; cerrar sesión legítima aunque se archive/cancele después | Denegado |
| activityResults | Leer propios | Crear solamente con cierre atómico de sesión propia y bloqueo correspondiente; leer propios coherentes | Denegado |
| activeExecutionSessions | Sin acceso cliente | GET del bloqueo propio coherente o de su ausencia; crear con sesión; eliminar exclusivamente al cerrar o resolver su misma sesión terminal | Denegado |

El borrado físico cliente de pacientes, terapias, actividades, sesiones y resultados está denegado. No existe listado general de bloqueos ni actualización de un bloqueo existente. Los resultados son inmutables y su ID coincide con la sesión. Los clientes no pueden actualizar sus anclas de identidad.

## Inicios y cierres

Un inicio requiere paciente existente/no archivado y terapia existente/active, además de actividad disponible, referencias coincidentes, configuración válida en el servicio y controles de esquema en reglas. Una sesión autorizada conserva la posibilidad de completarse o interrumpirse tras archivado, pausa o cancelación, sin necesitar lectura clínica ni lectura infantil de actividades retiradas.

Una referencia huérfana o un bloqueo inconsistente preexistente falla de forma cerrada: no se borra ni repara automáticamente. El propietario mantiene sus lecturas profesionales de los registros que aún existen; recuperar navegación de padres ya borrados requiere revisión separada. No se reconstruyen pacientes/terapias reales.

## Consultas infantiles

El listado descubre únicamente scopes no clínicos activos. Cada suscripción de actividades incluye `childId == vínculo`, `psychologistId == propietario anclado`, `therapyId == scope concreto` y `status in [assigned, inProgress]`. Las reglas vuelven a comprobar los padres. Un scope falso no concede acceso. Preview hace además un GET `Source.server` antes de abrir el motor.

## Reversión protegida

Las reglas de rollback conservan exactamente todos estos controles de identidad, padres, scopes y actividades, y sustituyen únicamente los tres bloques de FASE 10 por denegación total. `verify-local.cjs` comprueba esa proyección, no solamente la presencia de cadenas de texto. No utilizar las reglas históricas vulnerables como reversión de RC2.
