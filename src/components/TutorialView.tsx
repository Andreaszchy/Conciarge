import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronRight,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createTutorialProcedureDoc,
  deleteTutorialProcedureDoc,
  subscribeToTutorialProcedures,
  TUTORIAL_CATEGORIES,
  TUTORIAL_CATEGORY_META,
  TUTORIAL_LIMITS,
  type TutorialCategory,
  type TutorialProcedure,
  updateTutorialProcedureDoc,
} from '../services/tutorialService';

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function TutorialView({ ownerId }: { ownerId: string }) {
  const [procedures, setProcedures] = useState<TutorialProcedure[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TutorialCategory>('all');

  // Consult modal state
  const [activeProcedureId, setActiveProcedureId] = useState<string | null>(null);
  const [checkedStepsById, setCheckedStepsById] = useState<Record<string, number[]>>({});

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [categoria, setCategoria] = useState<TutorialCategory>('atencion_huesped');
  const [resumen, setResumen] = useState('');
  const [pasos, setPasos] = useState<string[]>(['']);
  const [notas, setNotas] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Inline delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!ownerId) return;
    setLoading(true);
    setSyncError(null);
    const unsub = subscribeToTutorialProcedures(
      (items) => {
        setProcedures(items);
        setLoading(false);
      },
      () => {
        setSyncError('No se pudo cargar la lista de procedimientos.');
        setLoading(false);
      }
    );
    return unsub;
  }, [ownerId]);

  const activeProcedure = useMemo(
    () => (activeProcedureId ? procedures.find((p) => p.id === activeProcedureId) ?? null : null),
    [procedures, activeProcedureId]
  );

  const filteredProcedures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return procedures.filter((proc) => {
      if (categoryFilter !== 'all' && proc.categoria !== categoryFilter) return false;
      if (q) {
        const hay = `${proc.titulo} ${proc.resumen} ${proc.pasos.join(' ')} ${proc.notas} ${TUTORIAL_CATEGORY_META[proc.categoria].label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [procedures, searchQuery, categoryFilter]);

  const categoryCounts = useMemo(() => {
    const map = new Map<TutorialCategory, number>();
    for (const p of procedures) {
      map.set(p.categoria, (map.get(p.categoria) ?? 0) + 1);
    }
    return map;
  }, [procedures]);

  const hasFilters = searchQuery.trim().length > 0 || categoryFilter !== 'all';

  const openCreateModal = () => {
    setFormError(null);
    setEditingId(null);
    setTitulo('');
    setCategoria('atencion_huesped');
    setResumen('');
    setPasos(['']);
    setNotas('');
    setFormOpen(true);
  };

  const openEditModal = (proc: TutorialProcedure) => {
    setFormError(null);
    setEditingId(proc.id);
    setTitulo(proc.titulo);
    setCategoria(proc.categoria);
    setResumen(proc.resumen);
    setPasos(proc.pasos.length > 0 ? [...proc.pasos] : ['']);
    setNotas(proc.notas);
    setActiveProcedureId(null);
    setFormOpen(true);
  };

  const handleStepChange = (index: number, value: string) => {
    setPasos((prev) => prev.map((step, i) => (i === index ? value : step)));
  };

  const handleAddStep = () => {
    setPasos((prev) => (prev.length >= TUTORIAL_LIMITS.maxSteps ? prev : [...prev, '']));
  };

  const handleRemoveStep = (index: number) => {
    setPasos((prev) => {
      if (prev.length <= 1) return [''];
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    setPasos((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanSteps = pasos.map((p) => p.trim()).filter(Boolean);
    if (!titulo.trim()) {
      setFormError('Escribe un título para el procedimiento.');
      return;
    }
    if (cleanSteps.length === 0) {
      setFormError('Agrega al menos un paso con contenido.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        titulo: titulo.trim(),
        categoria,
        resumen: resumen.trim(),
        pasos: cleanSteps,
        notas: notas.trim(),
      };
      if (editingId) {
        await updateTutorialProcedureDoc(editingId, payload);
      } else {
        await createTutorialProcedureDoc(ownerId, payload);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : editingId
            ? 'No se pudo actualizar el procedimiento.'
            : 'No se pudo guardar el procedimiento.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (procedureId: string) => {
    setDeletingId(procedureId);
    setActionError(null);
    try {
      await deleteTutorialProcedureDoc(procedureId);
      setConfirmDeleteId(null);
      if (activeProcedureId === procedureId) {
        setActiveProcedureId(null);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo eliminar el procedimiento.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const toggleCheckedStep = (procedureId: string, stepIndex: number) => {
    setCheckedStepsById((prev) => {
      const current = new Set(prev[procedureId] ?? []);
      if (current.has(stepIndex)) {
        current.delete(stepIndex);
      } else {
        current.add(stepIndex);
      }
      return {
        ...prev,
        [procedureId]: Array.from(current),
      };
    });
  };

  const resetCheckedSteps = (procedureId: string) => {
    setCheckedStepsById((prev) => ({
      ...prev,
      [procedureId]: [],
    }));
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-20 bg-white border border-slate-200 rounded-xl" />
        <div className="h-14 bg-white border border-slate-200 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Tutorial</h2>
          <p className="text-sm text-slate-600">
            Crea una lista de procedimientos paso a paso y consúltala rápidamente en cada caso.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nuevo procedimiento
        </button>
      </div>

      {/* Sync / Action Error Banners */}
      {(syncError || actionError) && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3 text-xs font-medium text-rose-800">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            {syncError ?? actionError}
          </span>
          {actionError && (
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Cerrar aviso"
              className="text-rose-700 hover:text-rose-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Search & Category Filter */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar procedimiento por título, paso o palabra clave..."
              aria-label="Buscar procedimientos"
              className="w-full h-10 pl-9 pr-9 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-teal-700 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | TutorialCategory)}
            aria-label="Filtrar procedimientos por categoría"
            className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="all">Todas las categorías ({procedures.length})</option>
            {TUTORIAL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {TUTORIAL_CATEGORY_META[cat].label} ({categoryCounts.get(cat) ?? 0})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-0.5">
          <span className="font-mono tabular-nums">
            Mostrando {filteredProcedures.length} de {procedures.length} procedimientos
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('all');
              }}
              className="inline-flex items-center gap-1 text-teal-800 font-medium hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar filtros
            </button>
          )}
        </div>
      </section>

      {/* Procedures Grid */}
      {filteredProcedures.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              {hasFilters
                ? 'Sin procedimientos con estos filtros'
                : 'Aún no hay procedimientos registrados'}
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {hasFilters
                ? 'Prueba con otra búsqueda o cambia la categoría seleccionada.'
                : 'Agrega guías paso a paso para cambios de habitación, quejas, emergencias o cualquier proceso que quieras consultar rápido.'}
            </p>
          </div>
          {!hasFilters && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Crear primer procedimiento
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredProcedures.map((proc) => {
            const catMeta = TUTORIAL_CATEGORY_META[proc.categoria];
            const isCreator = proc.ownerId === ownerId;
            return (
              <article
                key={proc.id}
                className="bg-white border border-slate-200 rounded-xl p-4 hover:border-teal-700 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${catMeta.swatchClass}`} />
                        <span className={`font-semibold ${catMeta.textClass}`}>{catMeta.label}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {proc.pasos.length} {proc.pasos.length === 1 ? 'paso' : 'pasos'}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {proc.titulo}
                      </h3>
                    </div>

                    {isCreator && (
                      <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(proc)}
                          aria-label={`Editar ${proc.titulo}`}
                          title="Editar"
                          className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(proc.id)}
                          aria-label={`Eliminar ${proc.titulo}`}
                          title="Eliminar"
                          className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {proc.resumen ? (
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {proc.resumen}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                      1. {proc.pasos[0]}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  {confirmDeleteId === proc.id ? (
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-medium text-rose-800">
                        ¿Eliminar procedimiento?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={deletingId === proc.id}
                          className="min-h-[32px] px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(proc.id)}
                          disabled={deletingId === proc.id}
                          className="min-h-[32px] px-3 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
                        >
                          {deletingId === proc.id ? 'Eliminando...' : 'Confirmar'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        Act. {formatShortDate(proc.updatedAtIso)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveProcedureId(proc.id)}
                        className="inline-flex items-center gap-1 min-h-[34px] px-3 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                        Consultar
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Consult Procedure Modal (interactive step-by-step checklist) */}
      {activeProcedure && (() => {
        const catMeta = TUTORIAL_CATEGORY_META[activeProcedure.categoria];
        const checkedSet = new Set(checkedStepsById[activeProcedure.id] ?? []);
        const doneCount = checkedSet.size;
        const isCreator = activeProcedure.ownerId === ownerId;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
            role="dialog"
            aria-modal="true"
            aria-labelledby="consult-procedure-title"
          >
            <div className="w-full max-w-xl max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${catMeta.swatchClass}`} />
                    <span className={`font-semibold ${catMeta.textClass}`}>{catMeta.label}</span>
                  </div>
                  <h3
                    id="consult-procedure-title"
                    className="text-lg font-bold text-slate-900 leading-snug"
                  >
                    {activeProcedure.titulo}
                  </h3>
                  {activeProcedure.resumen && (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {activeProcedure.resumen}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveProcedureId(null)}
                  aria-label="Cerrar procedimiento"
                  className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-700 tabular-nums">
                    Progreso: {doneCount} / {activeProcedure.pasos.length} pasos
                  </span>
                  {doneCount > 0 && (
                    <button
                      type="button"
                      onClick={() => resetCheckedSteps(activeProcedure.id)}
                      className="inline-flex items-center gap-1 text-teal-800 font-medium hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reiniciar checklist
                    </button>
                  )}
                </div>

                <ol className="space-y-2">
                  {activeProcedure.pasos.map((stepText, idx) => {
                    const isChecked = checkedSet.has(idx);
                    return (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => toggleCheckedStep(activeProcedure.id, idx)}
                          aria-pressed={isChecked}
                          className={`w-full text-left p-3 rounded-xl border flex items-start gap-3 transition-colors cursor-pointer ${
                            isChecked
                              ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
                              : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full border font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                              isChecked
                                ? 'bg-emerald-600 border-emerald-700 text-white'
                                : 'bg-slate-100 border-slate-300 text-slate-600'
                            }`}
                          >
                            {isChecked ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                          </span>
                          <span
                            className={`text-sm leading-relaxed break-words ${
                              isChecked ? 'line-through opacity-75' : ''
                            }`}
                          >
                            {stepText}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>

                {activeProcedure.notas && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                      Notas y recordatorios
                    </p>
                    <p className="text-xs text-amber-950 leading-relaxed whitespace-pre-wrap break-words">
                      {activeProcedure.notas}
                    </p>
                  </div>
                )}
              </div>

              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                {isCreator ? (
                  <button
                    type="button"
                    onClick={() => openEditModal(activeProcedure)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar procedimiento
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Solo lectura (creado por otro usuario)
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setActiveProcedureId(null)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Create / Edit Procedure Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="procedure-form-title"
        >
          <div className="w-full max-w-xl max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="procedure-form-title" className="text-base font-bold text-slate-900">
                {editingId ? 'Editar procedimiento' : 'Nuevo procedimiento'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Cerrar formulario"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Título</label>
                  <input
                    type="text"
                    maxLength={TUTORIAL_LIMITS.maxTitleLength}
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    placeholder="Ej. Cambio de habitación por queja"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Categoría</label>
                  <select
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value as TutorialCategory)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  >
                    {TUTORIAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {TUTORIAL_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Cuándo aplicarlo / Resumen (opcional)
                  </label>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {resumen.length}/{TUTORIAL_LIMITS.maxSummaryLength}
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={TUTORIAL_LIMITS.maxSummaryLength}
                  value={resumen}
                  onChange={(e) => setResumen(e.target.value)}
                  placeholder="Ej. Usar cuando un huésped solicita reubicación por ruido o falla técnica."
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Pasos del procedimiento ({pasos.length}/{TUTORIAL_LIMITS.maxSteps})
                  </label>
                  <button
                    type="button"
                    onClick={handleAddStep}
                    disabled={pasos.length >= TUTORIAL_LIMITS.maxSteps}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-950 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar paso
                  </button>
                </div>

                <div className="space-y-2">
                  {pasos.map((stepText, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <span className="w-6 h-10 font-mono text-xs font-bold text-slate-500 flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}.
                      </span>
                      <textarea
                        rows={2}
                        maxLength={TUTORIAL_LIMITS.maxStepLength}
                        value={stepText}
                        onChange={(e) => handleStepChange(idx, e.target.value)}
                        placeholder={`Describe el paso ${idx + 1}...`}
                        className="flex-1 min-w-0 p-2.5 text-sm bg-white border border-slate-300 rounded-lg resize-none focus:border-teal-700 focus:outline-none"
                      />
                      <div className="flex flex-col gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveStep(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Subir paso ${idx + 1}`}
                          className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveStep(idx, 1)}
                          disabled={idx === pasos.length - 1}
                          aria-label={`Bajar paso ${idx + 1}`}
                          className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveStep(idx)}
                          aria-label={`Eliminar paso ${idx + 1}`}
                          className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Notas o recordatorios (opcional)
                  </label>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {notas.length}/{TUTORIAL_LIMITS.maxNotesLength}
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={TUTORIAL_LIMITS.maxNotesLength}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Ej. Extensiones telefónicas, escalamiento con gerente en turno..."
                  className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-lg resize-none focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  {saving
                    ? 'Guardando...'
                    : editingId
                      ? 'Guardar cambios'
                      : 'Guardar procedimiento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
