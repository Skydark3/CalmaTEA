# CalmaTEA FASE 10 Release Candidate 2

**Dictamen: NO APTO para solicitar todavía la publicación de Etapa B.** Las correcciones de seguridad pasan la validación Flutter y Firebase Emulator, pero falta completar la prueba Android y preparar, con autorización independiente, la compatibilidad de los perfiles infantiles y terapias ya existentes. No se publicó nada ni se modificó Firebase real. FASE 10 permanece abierta.

Fecha: 21 de noviembre de 2026, America/Bogota. Proyecto local: `C:\TEA`. Las pruebas Firebase se limitaron a `demo-calmatea-local`, Auth/Firestore Emulator en loopback. No se utilizaron credenciales administrativas para aprobar aserciones de permisos de usuario.

## Correcciones implementadas

El borrado físico de pacientes y terapias podía dejar referencias huérfanas, bloquear la administración de actividades y quitar el paciente requerido para consultar su historial. También se podían iniciar ejecuciones sin padres válidos. El vínculo basado solo en childId permitía una fuga si un tercero reutilizaba deliberadamente un ID borrado. Un chequeo previo de cero sesiones no protegía contra concurrencia.

RC2 sustituye el borrado por archivo/reactivación de pacientes y los estados ya existentes de terapia. Impide el borrado físico en servicios y reglas, conserva identidad e historial, y valida la relación entre cuenta, paciente, propietario, terapia, actividad, sesión y bloqueo. Los inicios requieren padres disponibles; una sesión legítima puede cerrarse después del archivo, pausa o cancelación sin leer actividades retiradas.

La pantalla infantil muestra la sesión pendiente aunque su actividad ya no aparezca en la lista. Interrumpirla exige confirmación, conserva la atomicidad y no inicia otra ejecución automáticamente. Preview permanece separado y efímero; no suscribe el recuperador persistente y comprueba mediante lectura fresca que la actividad sigue autorizada antes de abrirla.

El inventario detallado de archivos y diferencias está en [CHANGES.md](CHANGES.md). La matriz de autorización está en [PERMISSIONS.md](PERMISSIONS.md). La preparación, publicación futura y reversión están en [DEPLOYMENT.md](DEPLOYMENT.md).

## Regresiones de los 15 recorridos originales

Los identificadores R01–R15 representan los 15 recorridos de la auditoría previa, incluidos sus controles positivos. No se confunden esos controles con 15 vulnerabilidades distintas. Todas las aserciones siguientes pasaron bajo las reglas candidatas.

| Caso | Resultado de RC2 |
| --- | --- |
| R01 Finalización normal | Sesión/resultado únicos y liberación de su bloqueo; reintento idempotente |
| R02 Borrar paciente con historial | Denegado; padre e historial conservados |
| R03 Borrar terapia con dependencias | Denegado; cancelación de su actividad sigue permitida |
| R04 Retirar paciente durante sesión | Archivo permitido; cierre atómico permitido; nuevo inicio denegado |
| R05 Retirar terapia durante sesión | Pausa permitida; interrupción explícita y liberación permitidas; nuevo inicio denegado |
| R06 Cancelación durante sesión | Cierre legítimo permitido, sin autorizar otra ejecución |
| R07 Paciente huérfano preexistente | Lectura/inicio infantil y resultado incoherente denegados |
| R08 Terapia huérfana preexistente | Lectura/inicio infantil y resultado incoherente denegados |
| R09 Carrera archivo paciente/inicio | Estado serializable: inicio anterior al archivo puede cerrarse; posterior denegado |
| R10 Carrera pausa terapia/inicio | Misma garantía, con scope de disponibilidad coherente |
| R11 Consulta previa de cero sesiones | No permite perder el padre ante un inicio posterior |
| R12 Aislamiento de historial conservado | Dueño y niño autorizado acceden; otro paciente/profesional no |
| R13 Reutilización deliberada del ID | Sobrescritura ajena denegada; una sustitución legacy forzada en fixture invalida el vínculo antiguo |
| R14 Inmutabilidad y unicidad | Resultado conservado, sin sobrescritura, borrado ni duplicación |
| R15 Restricciones de integridad | Borrado de padres/actividad y cambio de tipo denegados; scopes rechazan campos clínicos |

Ocho pruebas adicionales cubren anclas ausentes/incorrectas/de otra generación, createdAt falsificado, compatibilidad de pacientes sin isArchived, scopes falsos, configuración vacía en nuevas actividades, manipulación de anclas por el niño, actividad inexistente, terapia de otro dueño y bloqueo inconsistente. Algunas pruebas agrupan varias aserciones. Total del archivo: **23/23**, detallado en `integrity-results.json`.

Las carreras ejecutan operaciones reales concurrentes con Promise.allSettled. La rama aceptada comprueba la precedencia mediante timestamps del servidor; no se usa el reloj del cliente para autorizar. La suite E2E existente añade la concurrencia de dos dispositivos sobre el bloqueo y reintentos.

## Pruebas ejecutadas

| Validación final | Resultado | Evidencia |
| --- | --- | --- |
| dart format | Archivos Dart modificados formateados | Comandos locales de esta intervención |
| flutter analyze | Sin problemas | flutter-analyze-final.log |
| Flutter completo tras el último cambio | **559/559** | flutter-final.log |
| Flutter focalizado | **66/66**, incluidos en la suite completa, no adicionales al total | flutter-focused-complete.log |
| Nuevo archivo Flutter RC2 | **13/13** | Suite focalizada y completa |
| Motor configuration-only | **35/35** pruebas focalizadas existentes | Suite focalizada |
| Consulta infantil de alcance concreto | **1/1** | firebase-final.log |
| Regresiones de integridad RC2 | **23/23** | firebase-final.log e integrity-results.json |
| Reversión protegida RC2 | **12/12** | firebase-final.log |
| Firestore Rules base | **32/32** | firebase-final.log |
| FASE 10 E2E | **12/12 suites, 28 casos aprobados** | firebase-final.log |
| Functions locales | Build TypeScript y **4/4** pruebas aprobados; sin despliegue/invocación | Salida de npm test en functions |
| Android integral RC2 | **NO EJECUTADO: arranque del entorno bloqueado** | android-avd-boot-error.log y android-status.json |

Las 12 suites E2E incluyen los ocho motores, historial, métricas, flujo integral y bloqueo/recuperación. La última contiene 17 casos; las otras once contienen uno cada una. No equivale a 12 recorridos UI Android. Las pruebas de Preview verifican finalizar, repetir, salir y disponer sin invocar servicios persistentes.

Los primeros intentos de reglas expusieron consultas infantiles sin restricciones suficientes. Se corrigió el contrato de consulta para incluir propietario y terapia concretos; no se relajaron reglas para hacerlas pasar. Se conservaron los logs de esos intentos y sus fallos. El registro `firebase-final.log`, posterior al último cambio de reglas, terminó con código 0.

## Presupuesto de reglas

La búsqueda de advertencias de 1000 expresiones, máximo de evaluación y límites de acceso en `firebase-final.log` y `firestore-final-debug.log` no encontró coincidencias de límite. Los permission-denied, errores de evaluación por campos ausentes y Null value error de las aserciones negativas son denegaciones esperadas, no advertencias de agotamiento. No se midió ni se afirma un máximo numérico exacto de expresiones/lecturas por operación. Las comprobaciones cruzadas usan lecturas cacheables compartidas del mismo grafo y getAfter para la atomicidad.

## Android y preservación del entorno

Durante la preparación Android se agotó el disco C:. Una copia temporal nueva del APK quedó incompleta; se eliminó únicamente esa copia parcial creada por esta prueba. Se conservaron los APK completos anteriores. Se comprimieron con NTFS 88 archivos de caché compilada; cada uno conservó el mismo SHA-256 antes/después. No se borraron esas cachés ni código fuente.

Al intentar arrancar Medium_Phone_API_37.0 se observó un fallo de Zygote/SystemServer: `Failed to read /data/misc/apexdata/com.android.permission/access.abx`, causado por `Unexpected magic 00000000`. El proceso Android no llegó a disponer de servicios package/activity utilizables. No se puede certificar el estado interno del almacenamiento del AVD después de este incidente. No se aplicó wipe-data, desinstalación, borrado de almacenamiento ni reparación de ese archivo.

También se probaron particiones/una instancia temporales independientes bajo build, sin cargar cuentas reales. Los arranques aislados no llegaron a una instancia utilizable; aparecieron restricciones de espacio/tamaño de partición y conflictos del lanzador. Se cerraron únicamente procesos iniciados por esta validación. No se cambió a la tablet ni se declaró Android aprobado. El soporte para particiones alternativas se contrastó con la [documentación oficial de Android Emulator](https://developer.android.com/studio/run/emulator-commandline).

No se instaló un APK de RC2 ni se generó uno entregable. El APK completo conservado `build/phase10-final-validation/before-android-test.apk` sigue teniendo SHA-256 `279851b9bc319cfff3d64ac5c8e6786e53ad3525b8753dae528ca25f78e40327`. El binario previo no incorpora estas correcciones locales. Recuperar o sustituir el AVD con almacenamiento limpio requiere un plan explícito que preserve su información; después deberá repetirse el recorrido Android extendido.

## Compatibilidad pendiente con Firebase real

Los pacientes antiguos sin isArchived son compatibles y se consideran no archivados. La corrección transaccional Motor no altera su implementación ni updatedAt y pasa sus 35 pruebas y las comprobaciones de reglas candidatas/rollback. La verificación nativa de ese método bajo RC2 fue preparada, pero no se cuenta como ejecutada al estar Android bloqueado.

Los perfiles infantiles antiguos necesitan `linkedPsychologistId` y `linkedChildCreatedAt`, copiado exactamente del Timestamp original del paciente. Las terapias existentes necesitan sus scopes seguros `therapyAccess`. **No se añadieron estos datos a producción.** No se considera preservada todavía la compatibilidad operativa de las cuentas infantiles reales: el candidato falla de forma cerrada para un perfil sin anclas, en lugar de autorizarlo únicamente por childId.

Esto requiere autorización independiente para inventario, verificación de identidad y preparación limitada de datos. No puede resolverse asignando automáticamente el dueño actual de cualquier childId: podría legitimar precisamente una identidad reutilizada. La propuesta exacta está en DEPLOYMENT.md. Los clientes profesionales antiguos también necesitan actualizarse para mantener el scope atómico al crear/editar terapias.

No hay migración de resultados, cambio de estados administrativos, cierre automático de sesiones, TTL ni cascada. Las referencias huérfanas antiguas y bloqueos inconsistentes quedan preservados, denegados al niño y sujetos a revisión autorizada, no a limpieza automática.

El conteo actual de pacientes conserva los archivados en el total; el conteo de terapias sigue contando documentos active. No se redefinieron métricas en esta intervención. Las cuatro consultas count siguen siendo independientes, no una instantánea atómica conjunta. La recuperación devuelve la sesión, no un checkpoint del progreso de cada motor.

## Paquete e integridad

| Artefacto | SHA-256 |
| --- | --- |
| Reglas candidatas RC2 | `fb651847caec49a68341f598d068a8f3a06237676077ca348cb320fcb6bce478` |
| Reversión protegida RC2 | `50c47af9e37e5a4d7f86bbdd75e32733a2fce8b08ca9e8bdf6b36fec2986cb74` |
| Índices, sin cambios | `0851e25b02ee6d4084a3f0b2836e298bb96b3d3cd0ac8a877ab135b2a02480d7` |
| Respaldo publicado anterior | `d3d6661464da65f0101bbc1304e1c452527f57d59216be8ec4e52d8cfe77029e` |

El manifiesto de esta carpeta fija archivos de aplicación, pruebas, artefactos y evidencias. `manifest.sha256` fija a su vez el manifiesto. El verificador comprueba que candidato y reglas raíz coinciden, que índices no cambiaron, que rollback difiere exclusivamente en los tres bloques de FASE 10, y que las configuraciones de publicación no incluyen servicios/hooks adicionales.

Se verifican también los paquetes congelados originales y las evidencias de Etapas A/B. Sus artefactos no cambiaron; se informa separadamente la deriva autorizada de archivos vivos que sus manifiestos históricos fijaban. No se afirma que esos archivos vivos sigan siendo los de RC1.

Firebase CLI local: **15.32.1**. SHA-256 de `firebase-tools/lib/bin/firebase.js`: `1e05ff8373e5a5c7222475a0d90d4db58c85c2f281d44d4884bc96062288b864`. Este hash identifica el punto de entrada, no certifica todos los módulos de npm.

## Producción y decisión siguiente

En esta intervención RC2 no se hicieron llamadas a Firebase producción ni lecturas de documentos reales. La última evidencia histórica disponible es el preflight de Etapa B del 21/11/2026 a las 13:38 America/Bogota: ruleset `e906613f-fbdc-43c0-abbc-d548cfeeac45`, hash del respaldo anterior e índice `CICAgOjXh4EK` READY. No se presenta esa evidencia como una consulta nueva de RC2.

El lector de metadatos incluido está preparado para una futura revisión autorizada; aquí solo se comprobó su sintaxis. La publicación requerirá nueva lectura de reglas/índices y comparación exacta. El archivo de índices permanece idéntico; Emulator no garantiza que las nuevas consultas infantiles estén cubiertas por los índices reales. No se inventó ni creó ninguno adicional.

Antes de solicitar nuevamente Etapa B se deben completar: Android integral en un AVD utilizable, preparación autorizada de vínculos/scopes existentes, comprobación real de compatibilidad de consultas y clientes, nueva lectura de metadatos y revisión de hashes. Después se necesitarán autorizaciones separadas para publicar reglas y para activar/probar persistencia real. La reversión conserva los controles nuevos y nunca borra datos.

**NO APTO para publicar en este estado. Correcciones locales validadas con las limitaciones anteriores. No se ejecutaron operaciones Git, despliegues, pruebas en Lenovo, activación real ni FASE 11. FASE 10 permanece abierta.**
