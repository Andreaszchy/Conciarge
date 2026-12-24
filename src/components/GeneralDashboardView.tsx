import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BedDouble,
  Bell,
  BookOpen,
  ClipboardList,
  Grid2x2,
  KeyRound,
  Sparkles,
  UtensilsCrossed,
  Wrench,
  X,
} from 'lucide-react';
import { useHotelOps } from '../context/HotelOpsContext';
import type { Survey } from '../types';
import { isRoomReady, SURVEY_AREA_KEYS, toLocalIsoDate } from '../types/hotelOps';

export type MainDashboardSection =
  | 'catalogo'
  | 'housekeeping'
  | 'plano'
  | 'mantenimiento'
  | 'recepcion'
  | 'restaurantes'
  | 'encuestas'
  | 'solicitudes'
  | 'tutorial'
  | 'reportes';

const ENABLED_MAIN_SECTIONS: ReadonlySet<MainDashboardSection> = new Set([
  'catalogo',
  'plano',
  'solicitudes',
  'tutorial',
]);

interface GeneralDashboardViewProps {
  userName?: string | null;
  surveys: Survey[];
  loading: boolean;
  onOpenSection: (section: MainDashboardSection) => void;
}

export function GeneralDashboardView({
  userName,
  surveys,
  loading,
  onOpenSection,
}: GeneralDashboardViewProps) {
  const {
    hotels,
    rooms,
    tickets,
    estancias,
    roomSurveys,
    solicitudes,
    restaurants,
    restaurantReservations,
    unreadAlerts,
    dismissAlert,
    loading: opsLoading,
  } = useHotelOps();

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const activeGeneralSurveys = surveys.filter((s) => s.status === 'active').length;

  const summary = useMemo(() => {
    const totalCapacity = hotels.reduce((acc, h) => acc + h.totalRooms, 0);
    const loadedCount = rooms.length;
    const readyCount = rooms.filter((r) => isRoomReady(r.estado)).length;
    const readyPct = loadedCount > 0 ? Math.round((readyCount / loadedCount) * 100) : 0;
    const dirtyCount = rooms.filter((r) => r.estado === 'sucia').length;
    const buildingsCount = new Set(rooms.map((r) => `${r.hotelId}|${r.edificio}`)).size;

    const openTickets = tickets.filter((t) => t.estado !== 'resuelto').length;
    const urgentOpenTickets = tickets.filter(
      (t) => t.prioridad === 'urgente' && t.estado === 'abierto'
    ).length;

    const llegadasHoy = estancias.filter(
      (st) => st.fechaEntrada === todayIso && st.estado === 'reservada'
    ).length;
    const salidasHoy = estancias.filter(
      (st) => st.fechaSalida === todayIso && st.estado === 'en_casa'
    ).length;

    const pendingRequests = solicitudes.filter((s) => s.estado === 'pendiente').length;
    const pendingComplaints = solicitudes.filter(
      (s) => s.estado === 'pendiente' && s.tipo === 'queja'
    ).length;

    let csatPct = 0;
    if (roomSurveys.length > 0) {
      let totalScores = 0;
      let highScores = 0;
      for (const rs of roomSurveys) {
        for (const k of SURVEY_AREA_KEYS) {
          totalScores += 1;
          if (rs.calificaciones[k] >= 4) highScores += 1;
        }
      }
      csatPct = totalScores > 0 ? Math.round((highScores / totalScores) * 100) : 0;
    }

    const hotelInventory = hotels.map((hotel) => {
      const loaded = rooms.filter((r) => r.hotelId === hotel.id).length;
      const excess = Math.max(0, loaded - hotel.totalRooms);
      const isOver = excess > 0;
      const rawPct = hotel.totalRooms > 0 ? Math.round((loaded / hotel.totalRooms) * 100) : 0;
      return {
        hotel,
        loaded,
        excess,
        isOver,
        rawPct,
        barPct: Math.min(100, rawPct),
      };
    });

    const todayRes = restaurantReservations.filter(
      (r) => r.fecha === todayIso && r.estado !== 'cancelada'
    );
    const todayCovers = todayRes.reduce((acc, r) => acc + r.personas, 0);

    return {
      totalCapacity,
      loadedCount,
      hotelInventory,
      readyPct,
      dirtyCount,
      buildingsCount,
      openTickets,
      urgentOpenTickets,
      llegadasHoy,
      salidasHoy,
      pendingRequests,
      pendingComplaints,
      csatPct,
      roomSurveysCount: roomSurveys.length,
      restaurantsCount: restaurants.filter((r) => r.activo).length,
      todayRestaurantRes: todayRes.length,
      todayRestaurantCovers: todayCovers,
    };
  }, [
    hotels,
    rooms,
    tickets,
    estancias,
    solicitudes,
    roomSurveys,
    restaurants,
    restaurantReservations,
    todayIso,
  ]);

  const cards: Array<{
    id: MainDashboardSection;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    iconBgClass: string;
    stat: string;
  }> = [
    {
      id: 'catalogo',
      title: 'Catálogo de Habitaciones',
      description:
        'Inventario por hotel, edificio, piso y vista con validación única e importación/exportación CSV.',
      icon: BedDouble,
      iconBgClass: 'bg-slate-100 text-slate-800',
      stat: opsLoading
        ? 'Cargando...'
        : `${summary.loadedCount} / ${summary.totalCapacity} hab.`,
    },
    {
      id: 'housekeeping',
      title: 'Housekeeping',
      description:
        'Tablero kanban por estado, cambio a un toque y asignación individual o masiva por piso.',
      icon: Sparkles,
      iconBgClass: 'bg-amber-50 text-amber-800',
      stat: opsLoading
        ? 'Cargando...'
        : `${summary.readyPct}% listas · ${summary.dirtyCount} sucias`,
    },
    {
      id: 'plano',
      title: 'Plano de Habitaciones',
      description:
        'Esquema limpio sin fondo por torre, edificio, vista y piso con buscador de habitación.',
      icon: Grid2x2,
      iconBgClass: 'bg-sky-50 text-sky-800',
      stat: opsLoading ? 'Cargando...' : `${summary.buildingsCount} edificios · ${summary.loadedCount} hab.`,
    },
    {
      id: 'mantenimiento',
      title: 'Mantenimiento',
      description:
        'Tickets ligados a habitación por prioridad y responsable con bloqueo automático en urgencias.',
      icon: Wrench,
      iconBgClass: 'bg-rose-50 text-rose-800',
      stat: opsLoading
        ? 'Cargando...'
        : `${summary.openTickets} abiertos · ${summary.urgentOpenTickets} urg.`,
    },
    {
      id: 'recepcion',
      title: 'Recepción',
      description:
        'Disponibilidad por fechas, búsqueda por vista y nivel de piso, llegadas, salidas y check-in/out.',
      icon: KeyRound,
      iconBgClass: 'bg-emerald-50 text-emerald-800',
      stat: opsLoading
        ? 'Cargando...'
        : `${summary.llegadasHoy} lleg. · ${summary.salidasHoy} sal.`,
    },
    {
      id: 'restaurantes',
      title: 'Restaurantes',
      description:
        'Reservaciones cada 30 min (5:30–9:30 PM), cupos AI/E.P. y Elite con liberación del mismo día.',
      icon: UtensilsCrossed,
      iconBgClass: 'bg-teal-50 text-teal-800',
      stat: opsLoading
        ? 'Cargando...'
        : `${summary.todayRestaurantRes} hoy · ${summary.todayRestaurantCovers} pers.`,
    },
    {
      id: 'encuestas',
      title: 'Encuestas',
      description:
        'Encuestas QR por habitación con alertas automáticas y encuestas generales de satisfacción.',
      icon: ClipboardList,
      iconBgClass: 'bg-teal-50 text-teal-800',
      stat:
        opsLoading || loading
          ? 'Cargando...'
          : `${summary.roomSurveysCount} hab. · ${activeGeneralSurveys} gral.`,
    },
    {
      id: 'solicitudes',
      title: 'Solicitudes de Huéspedes',
      description:
        'Ama de llaves, mantenimiento, cambios de habitación, extensiones, quejas y más por habitación.',
      icon: Bell,
      iconBgClass: 'bg-amber-50 text-amber-800',
      stat: opsLoading
        ? 'Cargando...'
        : `${summary.pendingRequests} pend. · ${summary.pendingComplaints} quejas`,
    },
    {
      id: 'tutorial',
      title: 'Tutorial',
      description: 'Lista de procedimientos paso a paso para consultar en cada caso.',
      icon: BookOpen,
      iconBgClass: 'bg-teal-50 text-teal-800',
      stat: 'Guía de procedimientos',
    },
    {
      id: 'reportes',
      title: 'Reportes',
      description:
        'Ocupación, CSAT, NPS, rendimiento por torre/vista/piso, tendencia semanal y exportación CSV.',
      icon: BarChart3,
      iconBgClass: 'bg-slate-100 text-slate-900',
      stat: opsLoading
        ? 'Cargando...'
        : `CSAT ${summary.csatPct}% (n=${summary.roomSurveysCount})`,
    },
  ];

  const visibleCards = cards.filter((card) => ENABLED_MAIN_SECTIONS.has(card.id));
  const visibleAlerts = unreadAlerts.filter((alert) => alert.tipoAccion === 'solicitud');

  return (
    <div className="space-y-8">
      <section className="space-y-1.5">
        <p className="text-xs font-medium text-slate-500">
          {userName ? `Hola, ${userName}` : 'Espacio de gestión hotelera'}
        </p>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Panel general</h2>
        <p className="text-sm text-slate-600 max-w-2xl">
          Accede a los módulos habilitados de tu complejo hotelero desde un solo lugar.
        </p>
      </section>

      {/* Active Low-Score Survey Alerts */}
      {visibleAlerts.length > 0 && (
        <section aria-label="Alertas operativas activas" className="space-y-2">
          {visibleAlerts.slice(0, 3).map((alert) => (
            <div
              key={alert.id}
              className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs text-rose-950">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="font-medium">{alert.mensaje}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onOpenSection(alert.tipoAccion === 'ticket' ? 'mantenimiento' : 'solicitudes')
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 cursor-pointer"
                >
                  Atender
                </button>
                <button
                  type="button"
                  onClick={() => void dismissAlert(alert.id)}
                  aria-label="Descartar alerta"
                  className="p-1 text-rose-700 hover:text-rose-950 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Per-Hotel Inventory Summary: Cargadas / TotalRooms */}
      <section aria-label="Inventario por hotel" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Habitaciones por hotel
          </h3>
          <span className="font-mono text-xs tabular-nums text-slate-600">
            Total: <strong className="text-slate-900">{summary.loadedCount}</strong> /{' '}
            {summary.totalCapacity}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {summary.hotelInventory.map(({ hotel, loaded, excess, isOver, rawPct, barPct }) => (
            <button
              key={hotel.id}
              type="button"
              onClick={() => onOpenSection('catalogo')}
              className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer space-y-2 ${
                isOver
                  ? 'border-amber-300 bg-amber-50/20 hover:border-amber-400'
                  : 'border-slate-200 hover:border-teal-700'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">{hotel.nombre}</span>
                <span
                  className={`font-mono text-xs tabular-nums font-semibold ${
                    isOver ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  {rawPct}%
                </span>
              </div>

              <div className="flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-xl font-bold text-slate-900">{loaded}</span>
                <span className="text-xs text-slate-500">/ {hotel.totalRooms}</span>
              </div>

              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    loaded === 0 ? 'bg-slate-300' : isOver ? 'bg-amber-500' : 'bg-teal-700'
                  }`}
                  style={{ width: `${barPct}%` }}
                />
              </div>

              {isOver && (
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="tabular-nums">Excede por +{excess} hab.</span>
                </div>
              )}
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Secciones disponibles">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {visibleCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onOpenSection(card.id)}
                className="group text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-teal-700 transition-colors flex flex-col justify-between gap-5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-4">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.iconBgClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-teal-800 group-hover:translate-x-0.5 transition-all" />
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-teal-900 transition-colors">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{card.description}</p>
                  </div>
                </div>

                <div className="pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono text-[11px] tabular-nums text-slate-600 leading-snug">
                    {card.stat}
                  </span>
                  <span className="font-medium text-teal-800 shrink-0">Abrir</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
