import { formatDate, optionLabel, todayISO, type FieldValues } from '@ger/shared';
import {
  CAMPOS_PROGRESO,
  POSES,
  type Pose,
  type Progreso,
  type ProgresoResponse,
  type ProgresosResponse,
} from '@ger/shared/areas/gimnasio/registros.ts';
import { useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, Photo, RecordForm, RecordPhotos, Segmented, SelectField } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { photoProblem } from '../../core/photos.ts';
import { useApiQuery } from '../../core/useApi.ts';
import { BASE, errorMessage, resumen, useAviso } from './common.ts';
import styles from './View.module.css';

/** Pestaña Fotos: el comparador (dos fotos de la misma pose, lado a lado) y la galería. */

type Editor = { mode: 'create' } | { mode: 'update'; progreso: Progreso };

const POSE_FIELD = CAMPOS_PROGRESO.find((field) => field.key === 'pose')!;
const nombrePose = (pose: Pose) => optionLabel(POSE_FIELD, pose);
const POSE_OPTIONS = POSES.map((pose) => ({ value: pose, label: nombrePose(pose) }));

const DAY_MS = 86_400_000;
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / DAY_MS);
const etiqueta = (progreso: Progreso) => `${formatDate(progreso.fecha, { year: true })} · ${progreso.code}`;

export function FotosTab() {
  const { api } = useCore();
  const lista = useApiQuery<ProgresosResponse>(`${BASE}/progreso`);
  const [pose, setPose] = useState<Pose>('frente');
  const [antes, setAntes] = useState<string | null>(null);
  const [despues, setDespues] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<Progreso | null>(null);
  const [aviso, setAviso] = useAviso(10_000);

  async function guardar(values: FieldValues) {
    if (editor?.mode !== 'update') return;
    const { progreso } = await api.patch<ProgresoResponse>(`${BASE}/progreso/${editor.progreso.code}`, values);
    setEditor(null);
    setAviso(`✅ ${progreso.code} guardado: ${resumen(CAMPOS_PROGRESO, progreso)}`);
    lista.reload();
  }

  function creado(progreso: Progreso, uploadError: string | null) {
    setEditor(null);
    setAviso(
      uploadError
        ? `⚠️ Se guardó ${progreso.code}, pero la foto no se subió: ${uploadError}. Subila desde Editar.`
        : `✅ ${progreso.code} guardado: ${resumen(CAMPOS_PROGRESO, progreso)}`,
    );
    elegirPose(progreso.pose);
    lista.reload();
  }

  async function borrar(progreso: Progreso) {
    await api.delete(`${BASE}/progreso/${progreso.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${progreso.code} borrado`);
    lista.reload();
  }

  function elegirPose(next: Pose) {
    setPose(next);
    setAntes(null);
    setDespues(null);
  }

  if (lista.error && !lista.data) {
    return (
      <Card>
        <EmptyState icon="⚠️" title="No se pudieron traer los datos">
          <p>{lista.error.message}</p>
          <Button onClick={lista.reload}>Reintentar</Button>
        </EmptyState>
      </Card>
    );
  }

  const progresos = lista.data?.progresos ?? [];
  // Las de esta pose que tienen foto, de la más vieja a la más nueva. De entrada: la primera y la última.
  const comparables = progresos.filter((p) => p.pose === pose && p.fotos.length > 0).reverse();
  const izquierda = comparables.find((p) => p.code === antes) ?? comparables[0];
  const derecha = comparables.find((p) => p.code === despues) ?? comparables.at(-1);
  const opciones = comparables.map((p) => ({ value: p.code, label: etiqueta(p) }));

  return (
    <>
      <div className={styles.toolbar}>
        {aviso && (
          <p className={styles.aviso} role="status">
            {aviso}
          </p>
        )}
        <Button variant="primary" className={styles.toolbarAction} onClick={() => setEditor({ mode: 'create' })}>
          + Foto de progreso
        </Button>
      </div>

      <Card className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Comparador</h3>
            <p className={styles.cardSubtitle}>
              {izquierda && derecha && izquierda !== derecha
                ? `${diasEntre(izquierda.fecha, derecha.fecha)} días entre una y otra`
                : 'Dos fotos de la misma pose, una al lado de la otra'}
            </p>
          </div>
          <Segmented label="Pose" value={pose} options={POSE_OPTIONS} onChange={elegirPose} />
        </div>
        {izquierda && derecha && comparables.length >= 2 ? (
          <div className={styles.compare}>
            {[
              { label: 'Antes', progreso: izquierda, set: setAntes },
              { label: 'Después', progreso: derecha, set: setDespues },
            ].map(({ label, progreso, set }) => (
              <figure key={label} className={styles.compareSide}>
                <SelectField label={label} value={progreso.code} options={opciones} onChange={set} />
                <Photo id={progreso.fotos[0]!.id} alt={`${nombrePose(progreso.pose)} del ${etiqueta(progreso)}`} className={styles.comparePhoto} />
                {progreso.nota && <figcaption className={styles.muted}>{progreso.nota}</figcaption>}
              </figure>
            ))}
          </div>
        ) : (
          lista.data && (
            <EmptyState icon="📷" title={`Hacen falta 2 fotos de ${nombrePose(pose).toLowerCase()} para comparar`}>
              <p>
                {comparables.length === 1 ? 'Hay una sola. ' : ''}Subila con “+ Foto de progreso” o mandala por WhatsApp con el pie{' '}
                <strong>progreso {pose}</strong>.
              </p>
            </EmptyState>
          )
        )}
      </Card>

      <Card className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Galería</h3>
            <p className={styles.cardSubtitle}>{lista.data ? `${progresos.length} fotos de progreso, de la más nueva a la más vieja` : '…'}</p>
          </div>
        </div>
        {progresos.length > 0 ? (
          <ul className={styles.gallery}>
            {progresos.map((progreso) => (
              <li key={progreso.code} className={styles.galleryItem}>
                {progreso.fotos[0] ? (
                  <Photo id={progreso.fotos[0].id} alt={`${nombrePose(progreso.pose)} del ${etiqueta(progreso)}`} className={styles.galleryPhoto} />
                ) : (
                  <div className={`${styles.galleryPhoto} ${styles.noPhoto}`}>Sin foto: subila desde Editar</div>
                )}
                <p>
                  <strong>{nombrePose(progreso.pose)}</strong> <span className={styles.muted}>{etiqueta(progreso)}</span>
                </p>
                {progreso.nota && <p className={styles.note}>{progreso.nota}</p>}
                <div className={styles.galleryActions}>
                  <Button variant="ghost" size="sm" onClick={() => setEditor({ mode: 'update', progreso })} aria-label={`Editar ${progreso.code}`}>
                    Editar
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setABorrar(progreso)} aria-label={`Borrar ${progreso.code}`}>
                    Borrar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          lista.data && (
            <EmptyState icon="📷" title="Todavía no hay fotos de progreso">
              <p>Subí una con “+ Foto de progreso” o mandala por WhatsApp con el pie progreso.</p>
            </EmptyState>
          )
        )}
      </Card>

      <Dialog
        open={editor !== null}
        title={editor?.mode === 'update' ? `Editar ${editor.progreso.code}` : 'Nueva foto de progreso'}
        onClose={() => setEditor(null)}
      >
        {editor?.mode === 'create' && <NuevoProgreso pose={pose} onCreated={creado} onCancel={() => setEditor(null)} />}
        {editor?.mode === 'update' && (
          <>
            <RecordForm
              fields={CAMPOS_PROGRESO}
              mode="update"
              initial={editor.progreso}
              submitLabel="Guardar"
              onSubmit={guardar}
              onCancel={() => setEditor(null)}
            />
            <RecordPhotos code={editor.progreso.code} onChange={lista.reload} />
          </>
        )}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                Foto de progreso <strong>{resumen(CAMPOS_PROGRESO, aBorrar)}</strong>.
              </>
            }
            onConfirm={() => borrar(aBorrar)}
            onCancel={() => setABorrar(null)}
          />
        )}
      </Dialog>
    </>
  );
}

interface NuevoProgresoProps {
  /** La pose que se está mirando: viene elegida. */
  pose: Pose;
  /** Se creó el registro; `uploadError` si la foto no se pudo subir. */
  onCreated(progreso: Progreso, uploadError: string | null): void;
  onCancel(): void;
}

/** Elegir la foto y los datos; al guardar, se crea el registro y después se sube la foto. */
function NuevoProgreso({ pose, onCreated, onCancel }: NuevoProgresoProps) {
  const { api } = useCore();
  const [file, setFile] = useState<File | null>(null);

  async function guardar(values: FieldValues) {
    if (!file) throw new Error('Elegí la foto.');
    // Antes de crear el registro: así una foto que no sirve no deja uno vacío.
    const problema = photoProblem(file);
    if (problema) throw new Error(problema);
    const { progreso } = await api.post<ProgresoResponse>(`${BASE}/progreso`, values);
    try {
      await api.upload(`/registros/${progreso.code}/fotos`, file);
      onCreated(progreso, null);
    } catch (reason) {
      onCreated(progreso, errorMessage(reason));
    }
  }

  return (
    <>
      <label className={styles.fileField}>
        <span className={styles.fileLabel}>Foto</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <RecordForm
        fields={CAMPOS_PROGRESO}
        mode="create"
        initial={{ pose, fecha: todayISO() }}
        submitLabel="Guardar"
        onSubmit={guardar}
        onCancel={onCancel}
      />
    </>
  );
}
