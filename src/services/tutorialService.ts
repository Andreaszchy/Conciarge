import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

const COLLECTION_PATH = 'tutorialProcedures';
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export type TutorialCategory =
  | 'recepcion'
  | 'ama_de_llaves'
  | 'mantenimiento'
  | 'atencion_huesped'
  | 'restaurantes'
  | 'emergencia'
  | 'sistema'
  | 'otro';

export const TUTORIAL_CATEGORIES: TutorialCategory[] = [
  'recepcion',
  'ama_de_llaves',
  'mantenimiento',
  'atencion_huesped',
  'restaurantes',
  'emergencia',
  'sistema',
  'otro',
];

const VALID_CATEGORIES: ReadonlySet<TutorialCategory> = new Set(TUTORIAL_CATEGORIES);

export const TUTORIAL_CATEGORY_META: Record<
  TutorialCategory,
  { label: string; textClass: string; swatchClass: string }
> = {
  recepcion: { label: 'Recepción', textClass: 'text-emerald-800', swatchClass: 'bg-emerald-600' },
  ama_de_llaves: { label: 'Ama de llaves', textClass: 'text-cyan-800', swatchClass: 'bg-cyan-600' },
  mantenimiento: { label: 'Mantenimiento', textClass: 'text-orange-800', swatchClass: 'bg-orange-600' },
  atencion_huesped: {
    label: 'Atención al huésped',
    textClass: 'text-teal-800',
    swatchClass: 'bg-teal-600',
  },
  restaurantes: { label: 'Restaurantes', textClass: 'text-amber-900', swatchClass: 'bg-amber-600' },
  emergencia: { label: 'Emergencia', textClass: 'text-rose-800', swatchClass: 'bg-rose-600' },
  sistema: { label: 'Sistema / App', textClass: 'text-indigo-800', swatchClass: 'bg-indigo-600' },
  otro: { label: 'Otro', textClass: 'text-slate-700', swatchClass: 'bg-slate-500' },
};

export const TUTORIAL_LIMITS = {
  maxIdLength: 128,
  maxTitleLength: 140,
  maxSummaryLength: 400,
  maxSteps: 30,
  maxStepLength: 400,
  maxNotesLength: 600,
  maxQueryResults: 200,
} as const;

export interface TutorialProcedure {
  id: string;
  ownerId: string;
  titulo: string;
  categoria: TutorialCategory;
  resumen: string;
  pasos: string[];
  notas: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface TutorialProcedureInput {
  titulo: string;
  categoria: TutorialCategory;
  resumen: string;
  pasos: string[];
  notas: string;
}

interface FirestoreTutorialDoc {
  ownerId: string;
  titulo: string;
  categoria: TutorialCategory;
  resumen: string;
  pasos: string[];
  notas: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  return `${prefix}_${rand}`;
}

function assertValidId(value: string, label: string): string {
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length > TUTORIAL_LIMITS.maxIdLength ||
    !SAFE_ID_PATTERN.test(trimmed)
  ) {
    throw new Error(`${label} no válido.`);
  }
  return trimmed;
}

function normalizeProcedureInput(input: TutorialProcedureInput) {
  const titulo = input.titulo.trim();
  if (!titulo) {
    throw new Error('Escribe un título para el procedimiento.');
  }
  if (titulo.length > TUTORIAL_LIMITS.maxTitleLength) {
    throw new Error(`El título no puede superar los ${TUTORIAL_LIMITS.maxTitleLength} caracteres.`);
  }

  if (!VALID_CATEGORIES.has(input.categoria)) {
    throw new Error('Selecciona una categoría válida.');
  }

  const resumen = input.resumen.trim();
  if (resumen.length > TUTORIAL_LIMITS.maxSummaryLength) {
    throw new Error(`El resumen no puede superar los ${TUTORIAL_LIMITS.maxSummaryLength} caracteres.`);
  }

  const pasos = input.pasos.map((p) => p.trim()).filter(Boolean);
  if (pasos.length === 0) {
    throw new Error('Agrega al menos un paso al procedimiento.');
  }
  if (pasos.length > TUTORIAL_LIMITS.maxSteps) {
    throw new Error(`Máximo ${TUTORIAL_LIMITS.maxSteps} pasos por procedimiento.`);
  }
  for (let i = 0; i < pasos.length; i += 1) {
    if (pasos[i].length > TUTORIAL_LIMITS.maxStepLength) {
      throw new Error(
        `El paso ${i + 1} supera los ${TUTORIAL_LIMITS.maxStepLength} caracteres.`
      );
    }
  }

  const notas = input.notas.trim();
  if (notas.length > TUTORIAL_LIMITS.maxNotesLength) {
    throw new Error(`Las notas no pueden superar los ${TUTORIAL_LIMITS.maxNotesLength} caracteres.`);
  }

  return {
    titulo,
    categoria: input.categoria,
    resumen,
    pasos,
    notas,
  };
}

function timestampToIso(ts?: Timestamp | null): string {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  return new Date().toISOString();
}

export function subscribeToTutorialProcedures(
  onData: (items: TutorialProcedure[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, COLLECTION_PATH),
    where('categoria', 'in', TUTORIAL_CATEGORIES),
    limit(TUTORIAL_LIMITS.maxQueryResults)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: TutorialProcedure[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as FirestoreTutorialDoc;
        const safeCategory = VALID_CATEGORIES.has(data.categoria) ? data.categoria : 'otro';
        return {
          id: docSnap.id,
          ownerId: data.ownerId,
          titulo: typeof data.titulo === 'string' ? data.titulo : '',
          categoria: safeCategory,
          resumen: typeof data.resumen === 'string' ? data.resumen : '',
          pasos: Array.isArray(data.pasos)
            ? data.pasos.filter((p): p is string => typeof p === 'string')
            : [],
          notas: typeof data.notas === 'string' ? data.notas : '',
          createdAtIso: timestampToIso(data.createdAt),
          updatedAtIso: timestampToIso(data.updatedAt ?? data.createdAt),
        };
      });
      list.sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_PATH);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function createTutorialProcedureDoc(
  ownerId: string,
  input: TutorialProcedureInput
): Promise<string> {
  const safeOwnerId = assertValidId(ownerId, 'Usuario');
  const payload = normalizeProcedureInput(input);
  const procedureId = makeSafeId('proc');
  const path = `${COLLECTION_PATH}/${procedureId}`;

  try {
    await setDoc(doc(db, COLLECTION_PATH, procedureId), {
      ownerId: safeOwnerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return procedureId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTutorialProcedureDoc(
  procedureId: string,
  input: TutorialProcedureInput
): Promise<void> {
  const safeId = assertValidId(procedureId, 'Procedimiento');
  const payload = normalizeProcedureInput(input);
  const path = `${COLLECTION_PATH}/${safeId}`;

  try {
    await updateDoc(doc(db, COLLECTION_PATH, safeId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTutorialProcedureDoc(procedureId: string): Promise<void> {
  const safeId = assertValidId(procedureId, 'Procedimiento');
  const path = `${COLLECTION_PATH}/${safeId}`;

  try {
    await deleteDoc(doc(db, COLLECTION_PATH, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
