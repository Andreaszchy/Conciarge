import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Clock,
  Lock,
  Minus,
  Plus,
  Settings2,
  ShieldCheck,
  Unlock,
  Utensils,
} from 'lucide-react';
import { useHotelOps } from '../context/HotelOpsContext';
import type { RestaurantConfig, RestaurantDailyOverride } from '../types/hotelOps';
import {
  addDaysIso,
  computeSlotAvailability,
  formatTime12h,
  generateRestaurantTimeSlots,
  getDayOfWeekFromIso,
  toLocalIsoDate,
  WEEKDAY_SHORT_LABELS,
} from '../types/hotelOps';

type AdminSubTab = 'diario' | 'restaurantes' | 'reglas';

function formatShortDateEs(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function RestaurantAdminConfigPanel() {
  const {
    restaurants,
    restaurantOverrides,
    restaurantReservations,
    restaurantRules,
    updateRestaurantConfig,
    createRestaurant,
    saveRestaurantDailyOverride,
    updateRestaurantRules,
  } = useHotelOps();

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [subTab, setSubTab] = useState<AdminSubTab>('diario');

  // --- Daily slot/day override state ---
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedRestId, setSelectedRestId] = useState<string>(restaurants[0]?.id ?? 'alcazar');
  const [newCustomTime, setNewCustomTime] = useState<string>('22:00');
  const [dailyNotice, setDailyNotice] = useState<string | null>(null);

  // --- Restaurant config editing state ---
  const [editingRestId, setEditingRestId] = useState<string | null>(null);
  const [restDraft, setRestDraft] = useState<Omit<RestaurantConfig, 'id'> | null>(null);
  const [creatingRest, setCreatingRest] = useState(false);
  const [restFeedback, setRestFeedback] = useState<string | null>(null);

  // --- Rules feedback ---
  const [rulesSaved, setRulesSaved] = useState(false);

  const activeRestaurant = useMemo(
    () => restaurants.find((r) => r.id === selectedRestId) ?? restaurants[0] ?? null,
    [restaurants, selectedRestId]
  );

  const activeOverride = useMemo(() => {
    if (!activeRestaurant) return null;
    return (
      restaurantOverrides.find(
        (ov) => ov.restaurantId === activeRestaurant.id && ov.fecha === selectedDate
      ) ?? null
    );
  }, [restaurantOverrides, activeRestaurant, selectedDate]);

  const effectiveDayOpen = useMemo(() => {
    if (!activeRestaurant) return false;
    if (activeOverride) return activeOverride.abierto;
    const dow = getDayOfWeekFromIso(selectedDate);
    return activeRestaurant.activo && activeRestaurant.diasOperacion.includes(dow);
  }, [activeRestaurant, activeOverride, selectedDate]);

  const slotsForSelectedDay = useMemo(() => {
    if (!activeRestaurant) return [];
    const slotTimes = generateRestaurantTimeSlots(activeRestaurant, activeOverride);
    return slotTimes.map((hora) =>
      computeSlotAvailability({
        restaurant: activeRestaurant,
        fecha: selectedDate,
        hora,
        reservations: restaurantReservations,
        override: activeOverride,
        rules: restaurantRules,
        todayIso,
      })
    );
  }, [activeRestaurant, activeOverride, selectedDate, restaurantReservations, restaurantRules, todayIso]);

  const weekQuickDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysIso(todayIso, i)),
    [todayIso]
  );

  const buildBaseOverride = (): RestaurantDailyOverride => {
    if (activeOverride) {
      return {
        ...activeOverride,
        turnosCerrados: [...activeOverride.turnosCerrados],
        horariosAdicionales: [...activeOverride.horariosAdicionales],
        turnosExtra: Object.fromEntries(
          Object.entries(activeOverride.turnosExtra).map(([k, v]) => [k, { ...v }])
        ),
      };
    }
    return {
      id: `${activeRestaurant?.id ?? ''}|${selectedDate}`,
      restaurantId: activeRestaurant?.id ?? '',
      fecha: selectedDate,
      abierto: effectiveDayOpen,
      turnosCerrados: [],
      turnosExtra: {},
      horariosAdicionales: [],
    };
  };

  const showDailyToast = (msg: string) => {
    setDailyNotice(msg);
    window.setTimeout(() => setDailyNotice(null), 2600);
  };

  const handleToggleDayOpen = async () => {
    if (!activeRestaurant) return;
    const next = buildBaseOverride();
    next.abierto = !effectiveDayOpen;
    await saveRestaurantDailyOverride(next);
    showDailyToast(
      next.abierto
        ? `${activeRestaurant.nombre} abierto para el ${formatShortDateEs(selectedDate)}.`
        : `${activeRestaurant.nombre} cerrado para el ${formatShortDateEs(selectedDate)}.`
    );
  };

  const handleToggleSlotClosed = async (hora: string) => {
    if (!activeRestaurant) return;
    const next = buildBaseOverride();
    const isClosed = next.turnosCerrados.includes(hora);
    next.turnosCerrados = isClosed
      ? next.turnosCerrados.filter((h) => h !== hora)
      : [...next.turnosCerrados, hora];
    await saveRestaurantDailyOverride(next);
    showDailyToast(
      isClosed
        ? `Turno de ${formatTime12h(hora)} reabierto.`
        : `Turno de ${formatTime12h(hora)} cerrado para esta fecha.`
    );
  };

  const handleAdjustSlotExtra = async (hora: string, delta: number) => {
    if (!activeRestaurant) return;
    const next = buildBaseOverride();
    const current = next.turnosExtra[hora] ?? { estandarExtra: 0, eliteExtra: 0 };
    const currentTotalExtra = current.estandarExtra + current.eliteExtra;
    const nextTotalExtra = Math.max(-activeRestaurant.capacidadPorTurno, currentTotalExtra + delta);
    next.turnosExtra[hora] = {
      estandarExtra: nextTotalExtra,
      eliteExtra: 0,
    };
    await saveRestaurantDailyOverride(next);
  };

  const handleAddCustomSlot = async () => {
    if (!activeRestaurant || !/^\d{2}:\d{2}$/.test(newCustomTime)) return;
    const next = buildBaseOverride();
    next.abierto = true;
    if (!next.horariosAdicionales.includes(newCustomTime)) {
      next.horariosAdicionales = [...next.horariosAdicionales, newCustomTime];
    }
    next.turnosCerrados = next.turnosCerrados.filter((h) => h !== newCustomTime);
    await saveRestaurantDailyOverride(next);
    showDailyToast(`Horario extra ${formatTime12h(newCustomTime)} abierto para esta fecha.`);
  };

  const handleOpenEditRestaurant = (rest: RestaurantConfig) => {
    setCreatingRest(false);
    setEditingRestId(rest.id);
    setRestDraft({
      nombre: rest.nombre,
      cocina: rest.cocina,
      ubicacion: rest.ubicacion,
      codigoVestimenta: rest.codigoVestimenta,
      capacidadPorTurno: rest.capacidadPorTurno,
      cupoEstandar: rest.cupoEstandar,
      cupoElite: rest.cupoElite,
      horaInicio: rest.horaInicio,
      horaFin: rest.horaFin,
      intervaloMinutos: rest.intervaloMinutos,
      activo: rest.activo,
      diasOperacion: [...rest.diasOperacion],
    });
    setRestFeedback(null);
  };

  const handleStartCreateRestaurant = () => {
    setEditingRestId(null);
    setCreatingRest(true);
    setRestDraft({
      nombre: '',
      cocina: 'Especialidades de Autor',
      ubicacion: 'Castilla',
      codigoVestimenta: 'Casual elegante',
      capacidadPorTurno: 20,
      cupoEstandar: 20,
      cupoElite: 20,
      horaInicio: '17:30',
      horaFin: '21:30',
      intervaloMinutos: 30,
      activo: true,
      diasOperacion: [0, 1, 2, 3, 4, 5, 6],
    });
    setRestFeedback(null);
  };

  const handleTotalCapChange = (nextTotal: number) => {
    if (!restDraft) return;
    const safeTotal = Math.max(2, Math.min(120, Number.isNaN(nextTotal) ? 2 : nextTotal));
    setRestDraft({
      ...restDraft,
      capacidadPorTurno: safeTotal,
      cupoEstandar: safeTotal,
      cupoElite: safeTotal,
    });
  };

  const handleSaveRestaurantDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restDraft) return;
    if (!restDraft.nombre.trim()) return;

    if (creatingRest) {
      await createRestaurant(restDraft);
      setRestFeedback(`Restaurante "${restDraft.nombre.trim()}" creado.`);
    } else if (editingRestId) {
      await updateRestaurantConfig(editingRestId, restDraft);
      setRestFeedback(`Configuración de "${restDraft.nombre.trim()}" actualizada.`);
    }
    setCreatingRest(false);
    setEditingRestId(null);
    setRestDraft(null);
  };

  const handleRulePatch = async (patch: Parameters<typeof updateRestaurantRules>[0]) => {
    await updateRestaurantRules(patch);
    setRulesSaved(true);
    window.setTimeout(() => setRulesSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        {(
          [
            { id: 'diario', label: 'Apertura diaria y cupos', icon: CalendarDays },
            { id: 'restaurantes', label: 'Restaurantes y horarios', icon: Utensils },
            { id: 'reglas', label: 'Reglas de acceso y Elite', icon: ShieldCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB A: Daily open/close & per-slot extra seats */}
      {subTab === 'diario' && activeRestaurant && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                Control diario de apertura y espacios por turno
              </h3>
              <p className="text-xs text-slate-600 max-w-2xl">
                Abre o cierra un restaurante en fechas específicas, habilita horarios adicionales o
                ajusta la capacidad total disponible en cada bloque de 30 minutos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={activeRestaurant.id}
                onChange={(e) => setSelectedRestId(e.target.value)}
                aria-label="Restaurante a configurar"
                className="h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre} ({r.capacidadPorTurno} / turno)
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Fecha a configurar"
                className="h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          {/* 7-day quick date picker */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {weekQuickDates.map((iso, idx) => {
              const selected = iso === selectedDate;
              const ov = restaurantOverrides.find(
                (o) => o.restaurantId === activeRestaurant.id && o.fecha === iso
              );
              const dow = getDayOfWeekFromIso(iso);
              const isOpen = ov
                ? ov.abierto
                : activeRestaurant.activo && activeRestaurant.diasOperacion.includes(dow);
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDate(iso)}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-[11px] font-medium opacity-80">
                    {idx === 0 ? 'Hoy' : idx === 1 ? 'Mañana' : WEEKDAY_SHORT_LABELS[dow]}
                  </div>
                  <div className="text-xs font-bold tabular-nums mt-0.5">
                    {formatShortDateEs(iso)}
                  </div>
                  <div
                    className={`text-[11px] mt-1 font-medium ${
                      selected
                        ? isOpen
                          ? 'text-teal-300'
                          : 'text-rose-300'
                        : isOpen
                          ? 'text-teal-800'
                          : 'text-rose-700'
                    }`}
                  >
                    {isOpen ? 'Abierto' : 'Cerrado'}
                  </div>
                </button>
              );
            })}
          </div>

          {dailyNotice && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900">
              <Check className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{dailyNotice}</span>
            </div>
          )}

          {/* Day master switch + Add extra time slot */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900">
                {activeRestaurant.nombre} · {formatShortDateEs(selectedDate)}
              </p>
              <p className="text-xs text-slate-600">
                Estado del servicio:{' '}
                <strong className={effectiveDayOpen ? 'text-teal-800' : 'text-rose-700'}>
                  {effectiveDayOpen ? 'Abierto para reservaciones' : 'Cerrado este día'}
                </strong>
                {' · '}
                Capacidad base por turno: {activeRestaurant.capacidadPorTurno} lugares
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={newCustomTime}
                  onChange={(e) => setNewCustomTime(e.target.value)}
                  aria-label="Abrir horario adicional"
                  className="h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => void handleAddCustomSlot()}
                  className="inline-flex items-center gap-1 h-9 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Abrir horario
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleToggleDayOpen()}
                className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveDayOpen
                    ? 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                    : 'bg-teal-700 text-white hover:bg-teal-800'
                }`}
              >
                {effectiveDayOpen ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Cerrar este día
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    Abrir este día
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Slot-by-slot adjustment table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Horario</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4">Reservados</th>
                  <th className="py-3 px-4">Capacidad del turno</th>
                  <th className="py-3 px-4 text-right">Disponibles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {slotsForSelectedDay.map((slot) => {
                  const extra = activeOverride?.turnosExtra[slot.hora];
                  const extraTotal = (extra?.estandarExtra ?? 0) + (extra?.eliteExtra ?? 0);
                  const isCustomTime = activeOverride?.horariosAdicionales.includes(slot.hora);
                  return (
                    <tr
                      key={slot.hora}
                      className={slot.isSlotOpen ? 'hover:bg-slate-50/70' : 'bg-slate-50/80'}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {formatTime12h(slot.hora)}
                        </span>
                        {isCustomTime && (
                          <span className="ml-2 text-[11px] font-medium text-teal-800">
                            · Extra
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!effectiveDayOpen}
                          onClick={() => void handleToggleSlotClosed(slot.hora)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                            slot.isSlotOpen
                              ? 'bg-teal-50 text-teal-900 hover:bg-teal-100'
                              : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          }`}
                        >
                          {slot.isSlotOpen ? 'Abierto' : 'Cerrado'}
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {slot.totalUsed} pers. ({slot.usedStandard} AI/EP · {slot.usedElite} Elite)
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!effectiveDayOpen || slot.totalCap <= 0}
                            onClick={() => void handleAdjustSlotExtra(slot.hora, -1)}
                            aria-label={`Reducir capacidad ${slot.hora}`}
                            className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-16 text-center font-mono text-xs font-bold tabular-nums text-slate-900">
                            {slot.totalCap}
                            {extraTotal !== 0 && (
                              <span className="text-teal-700 font-normal">
                                {' '}
                                ({extraTotal > 0 ? `+${extraTotal}` : extraTotal})
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            disabled={!effectiveDayOpen}
                            onClick={() => void handleAdjustSlotExtra(slot.hora, 1)}
                            aria-label={`Aumentar capacidad ${slot.hora}`}
                            className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums text-teal-800 whitespace-nowrap">
                        {slot.isSlotOpen ? `${slot.totalRemaining} lugares` : 'Cerrado'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB B: Restaurants & Base Capacities / Hours */}
      {subTab === 'restaurantes' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Catálogo y configuración base de restaurantes
              </h3>
              <p className="text-xs text-slate-600">
                Ajusta la capacidad completa por bloque de 30 minutos (20 / 15 espacios), horarios y
                días de operación.
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartCreateRestaurant}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Agregar restaurante
            </button>
          </div>

          {restFeedback && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900">
              <Check className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{restFeedback}</span>
            </div>
          )}

          {/* Create / Edit form */}
          {restDraft && (
            <form
              onSubmit={(e) => void handleSaveRestaurantDraft(e)}
              className="bg-white border border-teal-700 rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="text-sm font-bold text-slate-900">
                  {creatingRest ? 'Nuevo restaurante' : `Editando: ${restDraft.nombre}`}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setRestDraft(null);
                    setEditingRestId(null);
                    setCreatingRest(false);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Nombre</label>
                  <input
                    type="text"
                    required
                    value={restDraft.nombre}
                    onChange={(e) => setRestDraft({ ...restDraft, nombre: e.target.value })}
                    placeholder="Ej. Alcázar"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Especialidad</label>
                  <input
                    type="text"
                    required
                    value={restDraft.cocina}
                    onChange={(e) => setRestDraft({ ...restDraft, cocina: e.target.value })}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Ubicación / Hotel</label>
                  <input
                    type="text"
                    required
                    value={restDraft.ubicacion}
                    onChange={(e) => setRestDraft({ ...restDraft, ubicacion: e.target.value })}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Vestimenta</label>
                  <input
                    type="text"
                    value={restDraft.codigoVestimenta}
                    onChange={(e) => setRestDraft({ ...restDraft, codigoVestimenta: e.target.value })}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Capacidad / turno
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={120}
                    value={restDraft.capacidadPorTurno}
                    onChange={(e) => handleTotalCapChange(Number.parseInt(e.target.value, 10))}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Inicio</label>
                  <input
                    type="time"
                    value={restDraft.horaInicio}
                    onChange={(e) => setRestDraft({ ...restDraft, horaInicio: e.target.value })}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Último turno</label>
                  <input
                    type="time"
                    value={restDraft.horaFin}
                    onChange={(e) => setRestDraft({ ...restDraft, horaFin: e.target.value })}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Intervalo</label>
                  <select
                    value={restDraft.intervaloMinutos}
                    onChange={(e) =>
                      setRestDraft({
                        ...restDraft,
                        intervaloMinutos: Number.parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Días de operación habitual
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_SHORT_LABELS.map((dayLabel, dow) => {
                      const active = restDraft.diasOperacion.includes(dow);
                      return (
                        <button
                          key={dayLabel}
                          type="button"
                          onClick={() => {
                            const nextDays = active
                              ? restDraft.diasOperacion.filter((d) => d !== dow)
                              : [...restDraft.diasOperacion, dow].sort((a, b) => a - b);
                            setRestDraft({ ...restDraft, diasOperacion: nextDays });
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {dayLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={restDraft.activo}
                      onChange={(e) => setRestDraft({ ...restDraft, activo: e.target.checked })}
                      className="w-4 h-4 accent-teal-700"
                    />
                    Restaurante activo
                  </label>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Restaurant list */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {restaurants.map((rest) => {
              const slotCount = generateRestaurantTimeSlots(rest).length;
              return (
                <div
                  key={rest.id}
                  className={`bg-white border rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                    rest.activo ? 'border-slate-200' : 'border-slate-200 opacity-70'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-slate-900">{rest.nombre}</h4>
                        <p className="text-xs text-slate-500">
                          {rest.cocina} · {rest.ubicacion}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          rest.activo ? 'text-teal-800' : 'text-slate-500'
                        }`}
                      >
                        {rest.activo ? 'Activo' : 'Pausado'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-500 block">Capacidad por turno</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {rest.capacidadPorTurno} lugares
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Disponibilidad</span>
                        <span className="font-semibold text-teal-800">
                          Completa en cada turno
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-slate-600 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {formatTime12h(rest.horaInicio)} – {formatTime12h(rest.horaFin)} · c/
                        {rest.intervaloMinutos}m ({slotCount} turnos)
                      </span>
                    </div>

                    <p className="text-xs text-slate-500">
                      Días:{' '}
                      {rest.diasOperacion.length === 7
                        ? 'Todos los días'
                        : rest.diasOperacion.map((d) => WEEKDAY_SHORT_LABELS[d]).join(', ')}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void updateRestaurantConfig(rest.id, { activo: !rest.activo })}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      {rest.activo ? 'Pausar servicio' : 'Reactivar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditRestaurant(rest)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      Configurar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB C: Global Rules for Standard vs Elite & Same-Day Release */}
      {subTab === 'reglas' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6 max-w-3xl">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                Reglas de reservación por categoría de huésped
              </h3>
              <p className="text-xs text-slate-600">
                Configura ventanas de anticipación, límites por habitación y liberación automática de
                espacios Elite para el mismo día.
              </p>
            </div>
            {rulesSaved && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 shrink-0">
                <Check className="w-4 h-4" />
                Guardado
              </span>
            )}
          </div>

          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Anticipación máxima · All Inclusive y E.P.
                </label>
                <select
                  value={restaurantRules.maxDiasAnticipacionEstandar}
                  onChange={(e) =>
                    void handleRulePatch({
                      maxDiasAnticipacionEstandar: Number.parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                >
                  <option value={0}>Solo el mismo día (hoy)</option>
                  <option value={1}>Mismo día y día siguiente (hoy y mañana)</option>
                  <option value={2}>Hasta 2 días adelante</option>
                  <option value={3}>Hasta 3 días adelante</option>
                </select>
                <p className="text-[11px] text-slate-500">
                  Regla estándar del complejo: hoy y mañana (+1 día).
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Ventana semanal · Elite y Elite Millonarios
                </label>
                <select
                  value={restaurantRules.maxDiasAnticipacionElite}
                  onChange={(e) =>
                    void handleRulePatch({
                      maxDiasAnticipacionElite: Number.parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                >
                  <option value={6}>Toda la semana (7 días: hoy a +6)</option>
                  <option value={13}>Dos semanas (14 días)</option>
                </select>
                <p className="text-[11px] text-slate-500">
                  Permite a huéspedes Elite planificar cenas durante toda la semana.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Máximo por mesa y habitación
                </label>
                <select
                  value={restaurantRules.maxPersonasPorReservacion}
                  onChange={(e) =>
                    void handleRulePatch({
                      maxPersonasPorReservacion: Number.parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                >
                  {[2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} pax {n === 5 ? '(oficial)' : ''}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">
                  Límite de comensales por mesa y habitación en cada reservación.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Máximo de reservaciones por día
                </label>
                <select
                  value={restaurantRules.maxReservacionesPorDiaPorHabitacion}
                  onChange={(e) =>
                    void handleRulePatch({
                      maxReservacionesPorDiaPorHabitacion: Number.parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                >
                  <option value={1}>1 reservación por día</option>
                  <option value={2}>Hasta 2 reservaciones por día</option>
                </select>
                <p className="text-[11px] text-slate-500">
                  Evita reservas duplicadas en un mismo día para la misma habitación.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Tope semanal adicional para Elite
                </label>
                <select
                  value={restaurantRules.limiteSemanalElite === null ? 'none' : String(restaurantRules.limiteSemanalElite)}
                  onChange={(e) =>
                    void handleRulePatch({
                      limiteSemanalElite:
                        e.target.value === 'none' ? null : Number.parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                >
                  <option value="none">1 por día toda la semana</option>
                  <option value="1">Máximo 1 en toda la semana</option>
                  <option value="3">Máximo 3 en la semana</option>
                  <option value="5">Máximo 5 en la semana</option>
                </select>
                <p className="text-[11px] text-slate-500">
                  Permite restringir el total semanal para planes Elite si se requiere.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-teal-50/60 border border-teal-200 space-y-1">
              <p className="text-sm font-bold text-slate-900">
                Capacidad completa (20 / 15 espacios) en cada turno
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Los 20 espacios por turno (Alcázar, El Patio y La Cascada) y 15 espacios por turno
                (Ban Thai y Ban Horu) aparecen siempre completos para All Inclusive y E.P. en el día
                en curso y el día siguiente, y para Elite y Elite Millonarios en todos los días de
                la semana.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
