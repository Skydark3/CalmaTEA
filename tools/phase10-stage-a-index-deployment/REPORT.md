# CalmaTEA FASE 10 Etapa A índice de historial

Dictamen final: **ETAPA A APROBADA**. El índice exacto fue verificado en **READY**, sin cambios de reglas ni documentos. No se ha ejecutado Etapa B. FASE 10 permanece abierta.

## Fecha y destino

- Fecha: 21/11/2026, zona America/Bogota (UTC−05:00).
- Preflight: 13:05:57.991 local / `2026-11-21T18:05:57.991Z`.
- Solicitud única de creación: 13:06:18.534 local / `2026-11-21T18:06:18.534Z`.
- Respuesta HTTP 200: `2026-11-21T18:06:18.790Z`, operación inicialmente pendiente.
- Primera lectura READY: 13:11:13.631 local / `2026-11-21T18:11:13.631Z`.
- Verificación final independiente READY: 13:11:36.123 local / `2026-11-21T18:11:36.123Z`.
- Proyecto confirmado mediante metadatos: `calmatea-4c781`.
- Base confirmada por nombre, tipo e identidad interna contra respaldo: `(default)`, FIRESTORE_NATIVE, región `southamerica-west1`.

## Hashes e integridad

Los verificadores original y revisado terminaron correctamente antes de crear el índice. Se verificaron de nuevo en cada consulta posterior. Se conservaron los 38 archivos rastreados y los ocho archivos de respaldo del paquete original.

| Artefacto | SHA-256 |
| --- | --- |
| Manifiesto original congelado | `dfe213b2fbd8a2e9b67bab793ce7e029a60d55f9e5eef49394fb06e7de15c737` |
| Manifiesto candidato 21/11 | `fb16d9ae725df294281f1a820cfcbdb509dd9705d9b4776948dd6162f88cd90c` |
| Índices candidatos | `0851e25b02ee6d4084a3f0b2836e298bb96b3d3cd0ac8a877ab135b2a02480d7` |
| Reglas candidatas locales, NO publicadas | `5eb5bc27e86afb3d5509bd6d5ace1beacb1de0f8bf4106c3b558434a0afb089f` |
| Reglas publicadas y respaldo, antes/después | `d3d6661464da65f0101bbc1304e1c452527f57d59216be8ec4e52d8cfe77029e` |

Los paquetes originales y candidatos no se modificaron. Únicamente se añadieron herramientas y evidencias a este directorio.

## Comando y operación ejecutados

Google Cloud CLI está instalado, pero PowerShell denegó su lanzador `gcloud.ps1` durante la consulta de versión. No se cambió la política de ejecución ni se ejecutó el comando gcloud de creación. Se utilizó la alternativa expresamente autorizada: Firestore Admin REST API con ADC existente.

```powershell
node tools/phase10-stage-a-index-deployment/index-admin.cjs --inspect
node tools/phase10-stage-a-index-deployment/index-admin.cjs --create-once
node tools/phase10-stage-a-index-deployment/index-admin.cjs --status
node tools/phase10-release-candidate-2026-11-21/read-published.cjs --ready
```

La creación consistió en **un único POST**, con reintentos automáticos desactivados y un archivo de intención exclusivo que impide repetirlo accidentalmente:

```text
POST https://firestore.googleapis.com/v1/projects/calmatea-4c781/databases/(default)/collectionGroups/sessions/indexes
```

```json
{
  "queryScope": "COLLECTION",
  "fields": [
    {"fieldPath": "psychologistId", "order": "ASCENDING"},
    {"fieldPath": "childId", "order": "ASCENDING"},
    {"fieldPath": "startedAt", "order": "DESCENDING"}
  ]
}
```

Cliente: Node `v22.19.0`, `google-auth-library` `11.2.0`, ADC normal sin extraer credenciales de Firebase CLI. Los errores solo registran códigos técnicos; no se guardan tokens ni cabeceras.

## Recurso y definición observados

Índice: `CICAgOjXh4EK`.

```text
projects/calmatea-4c781/databases/(default)/collectionGroups/sessions/indexes/CICAgOjXh4EK
```

Collection group `sessions`; query scope `COLLECTION`; campos:

1. `psychologistId ASCENDING`.
2. `childId ASCENDING`.
3. `startedAt DESCENDING`.
4. `__name__ DESCENDING`, añadido automáticamente por Firestore y comprobado al normalizar la definición.

Firestore informa además `density: SPARSE_ALL`. No se envió una opción de densidad distinta ni se modificaron índices de campo único. El nombre de la operación está registrado en `creation-response.json`.

Estado final del recurso: **READY**. Durante el seguimiento se conservaron cuatro lecturas CREATING y una READY; una comprobación adicional con el verificador del paquete congelado volvió a confirmar READY. No hubo NEEDS_REPAIR ni errores de creación.

## Comparación y reglas

- Antes: cero índices compuestos.
- Después: un índice compuesto, exclusivamente el autorizado.
- Añadidos: `CICAgOjXh4EK`. Eliminados: ninguno.
- Política de índices de campo único: idéntica al respaldo.
- Ruleset antes y después: `e906613f-fbdc-43c0-abbc-d548cfeeac45`.
- Release sin cambios: `2026-10-08T18:50:32.162159Z`.
- Contenido de reglas y SHA-256 idénticos al respaldo; release estable durante cada lectura.

## Validaciones y límites de la intervención

Las cuatro pruebas offline del instrumento pasaron 4/4: definición y campo automático, rechazo de índices extra o distintos, restricción a un endpoint POST específico, rechazo de DELETE/PATCH/PUT y de URLs de documentos. No fue necesario repetir Flutter porque no se modificó código de aplicación.

Operaciones sobre Firebase: GET de metadatos y un POST de creación de índice. Cero lecturas de documentos de aplicación; cero creaciones/modificaciones/eliminaciones de documentos. No se crearon sesiones, resultados ni bloqueos. No hubo despliegue general ni publicación de reglas/funciones, cambio de flags, activación de persistencia/historial/métricas, Git ni interacción con dispositivos.

## Evidencias y seguimiento

- `preflight.json`: hashes, identidad y metadatos anteriores.
- `creation-intent.json`: único POST autorizado y cuerpo exacto.
- `creation-response.json`: respuesta y recursos del índice/operación.
- `status-*.json`: lecturas posteriores conservadas por separado.
- `after.json`: última lectura y comparación de inventarios/reglas.
- `ready-verifier.json`: confirmación independiente con el verificador congelado, ejecutado con `--ready`.
- `index-admin.cjs` y `index-admin.test.cjs`: instrumento acotado y sus pruebas locales.
- `evidence-manifest.json` y `evidence-manifest.sha256`: hashes de los archivos de evidencia al finalizar.

No hubo respuesta ambigua ni error de creación. READY fue confirmado dentro de la ventana de diez minutos, sin ningún reintento del POST.

Riesgos pendientes: el índice no concede permisos de FASE 10 ni demuestra funcionamiento persistente real. Las reglas publicadas anteriores siguen vigentes; ejecución persistente, historial y métricas no se activaron. Tras esta creación, el modo histórico `--preflight` que exige cero índices ya no representa el inventario esperado: la verificación de esta etapa es `--ready`, sin editar los verificadores congelados.

Etapa B y cualquier activación funcional requieren autorización independiente.
