import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useHotelOps } from '../context/HotelOpsContext';
import { GUEST_REQUEST_LIMITS } from '../services/guestRequestService';
import type { GuestRequest, GuestRequestStatus, GuestRequestType } from '../types/hotelOps';
import {
  compareRoomNumbers,
  formatRoomNumber,
  GUEST_REQUEST_TYPE_META,
  GUEST_REQUEST_TYPES,
} from '../types/hotelOps';

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function GuestRequestsView() {
  const {
    currentUserId,
    hotels,
    rooms,
    solicitudes,
    loading,
    error,
    reload,
    hotelById,
    roomById,
    createGuestRequest,
    updateGuestRequest,
    updateGuestRequestStatus,
    deleteGuestRequest,
  } = useHotelOps();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | GuestRequestStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | GuestRequestType>('all');
  const [hotelFilter, setHotelFilter] = useState('all');

  // Create / edit request modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [roomSearch, setRoomSearch] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [roomSuggestionsOpen, setRoomSuggestionsOpen] = useState(false);
  const [highlightedRoomIdx, setHighlightedRoomIdx] = useState(0);
  const [tipo, setTipo] = useState<GuestRequestType>('toallas');
  const [estado, setEstado] = useState<GuestRequestStatus>('pendiente');
  const [descripcion, setDescripcion] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return solicitudes.filter((req) => {
      const room = roomById.get(req.roomId);
      if (statusFilter !== 'all' && req.estado !== statusFilter) return false;
      if (typeFilter !== 'all' && req.tipo !== typeFilter) return false;
      if (hotelFilter !== 'all' && room?.hotelId !== hotelFilter) return false;
      if (q) {
        const hay = `${req.descripcion} ${room?.numero ?? ''} ${room?.edificio ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [solicitudes, roomById, statusFilter, typeFilter, hotelFilter, searchQuery]);

  const counts = useMemo(() => {
    let pendientes = 0;
    let atendidas = 0;
    let quejasPendientes = 0;
    for (const r of solicitudes) {
      if (r.estado === 'pendiente') {
        pendientes += 1;
        if (r.tipo === 'queja') quejasPendientes += 1;
      } else {
        atendidas += 1;
      }
    }
    return { pendientes, atendidas, quejasPendientes, total: solicitudes.length };
  }, [solicitudes]);

  const selectedRoom = selectedRoomId ? roomById.get(selectedRoomId) ?? null : null;

  const modalRooms = useMemo(() => {
    const raw = roomSearch.trim();
    if (!raw) {
      return [...rooms].sort((a, b) => compareRoomNumbers(a.numero, b.numero)).slice(0, 12);
    }
    const q = raw.toLowerCase();
    const padded = formatRoomNumber(raw).toLowerCase();
    const exact: typeof rooms = [];
    const prefix: typeof rooms = [];
    const partial: typeof rooms = [];
    const byMeta: typeof rooms = [];

    for (const r of rooms) {
      const num = r.numero.toLowerCase();
      if (num === q || num === padded) {
        exact.push(r);
      } else if (num.startsWith(q) || num.startsWith(padded)) {
        prefix.push(r);
      } else if (num.includes(q)) {
        partial.push(r);
      } else {
        const hotelName = (hotelById.get(r.hotelId)?.nombre ?? '').toLowerCase();
        if (
          r.edificio.toLowerCase().includes(q) ||
          hotelName.includes(q) ||
          r.vista.toLowerCase().includes(q)
        ) {
          byMeta.push(r);
        }
      }
    }

    prefix.sort((a, b) => compareRoomNumbers(a.numero, b.numero));
    partial.sort((a, b) => compareRoomNumbers(a.numero, b.numero));
    byMeta.sort((a, b) => compareRoomNumbers(a.numero, b.numero));
    return [...exact, ...prefix, ...partial, ...byMeta].slice(0, 12);
  }, [rooms, roomSearch, hotelById]);

  const selectRoomOption = (roomId: string) => {
    const room = roomById.get(roomId);
    if (!room) return;
    setSelectedRoomId(room.id);
    setRoomSearch(room.numero);
    setRoomSuggestionsOpen(false);
    setHighlightedRoomIdx(0);
    setFormError(null);
  };

  const findExactRoomFromQuery = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const q = trimmed.toLowerCase();
    const padded = formatRoomNumber(trimmed).toLowerCase();
    return (
      rooms.find((r) => r.numero.toLowerCase() === q || r.numero.toLowerCase() === padded) ?? null
    );
  };

  const openModal = () => {
    setFormError(null);
    setEditingRequestId(null);
    setRoomSearch('');
    setSelectedRoomId('');
    setRoomSuggestionsOpen(false);
    setHighlightedRoomIdx(0);
    setTipo('toallas');
    setEstado('pendiente');
    setDescripcion('');
    setModalOpen(true);
  };

  const openEditModal = (req: GuestRequest) => {
    const existingRoom = roomById.get(req.roomId);
    setFormError(null);
    setEditingRequestId(req.id);
    setRoomSearch(existingRoom?.numero ?? '');
    setSelectedRoomId(req.roomId);
    setRoomSuggestionsOpen(false);
    setHighlightedRoomIdx(0);
    setTipo(req.tipo);
    setEstado(req.estado);
    setDescripcion(req.descripcion);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let resolvedRoomId = selectedRoomId;
    if (!resolvedRoomId) {
      const exactMatch = findExactRoomFromQuery(roomSearch);
      if (exactMatch) {
        resolvedRoomId = exactMatch.id;
        setSelectedRoomId(exactMatch.id);
        setRoomSearch(exactMatch.numero);
      }
    }

    if (!resolvedRoomId || !roomById.has(resolvedRoomId)) {
      setFormError('Escribe y selecciona una habitación válida de las sugerencias.');
      setRoomSuggestionsOpen(true);
      return;
    }
    if (!descripcion.trim()) {
      setFormError('Describe la solicitud del huésped.');
      return;
    }
    setSaving(true);
    try {
      if (editingRequestId) {
        await updateGuestRequest(editingRequestId, {
          roomId: resolvedRoomId,
          tipo,
          estado,
          descripcion: descripcion.trim(),
        });
      } else {
        await createGuestRequest({
          roomId: resolvedRoomId,
          tipo,
          descripcion: descripcion.trim(),
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : editingRequestId
            ? 'No se pudo actualizar la solicitud.'
            : 'No se pudo registrar la solicitud.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (requestId: string) => {
    setDeletingId(requestId);
    setActionError(null);
    try {
      await deleteGuestRequest(requestId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo eliminar la solicitud.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleStatus = async (requestId: string, nextStatus: GuestRequestStatus) => {
    setActionError(null);
    try {
      await updateGuestRequestStatus(requestId, nextStatus);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar el estado de la solicitud.'
      );
    }
  };

  const hasFilters =
    searchQuery.trim().length > 0 ||
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    hotelFilter !== 'all';

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-4">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <p className="text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Solicitudes de Huéspedes
          </h2>
          <p className="text-sm text-slate-600">
            Atención rápida de ama de llaves, mantenimiento, cambios de habitación, extensiones de
            estancia, quejas y más por habitación.
          </p>
        </div>

        <button
          type="button"
          onClick={openModal}
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Registrar solicitud
        </button>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Pendientes</p>
          <p className="font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {counts.pendientes}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Quejas pendientes</p>
          <p className="font-mono text-2xl font-bold text-rose-700 tabular-nums">
            {counts.quejasPendientes}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Atendidas</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {counts.atendidas}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total registradas</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">{counts.total}</p>
        </div>
      </section>

      {/* Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar habitación o detalle..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-teal-700 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | GuestRequestStatus)}
            aria-label="Filtrar solicitudes por estado"
            className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="all">Todos los estados</option>
            <option value="pendiente">Pendientes</option>
            <option value="atendida">Atendidas</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | GuestRequestType)}
            aria-label="Filtrar solicitudes por tipo"
            className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="all">Todos los tipos</option>
            {GUEST_REQUEST_TYPES.map((t) => (
              <option key={t} value={t}>
                {GUEST_REQUEST_TYPE_META[t].label}
              </option>
            ))}
          </select>

          <select
            value={hotelFilter}
            onChange={(e) => setHotelFilter(e.target.value)}
            aria-label="Filtrar solicitudes por hotel"
            className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="all">Todos los hoteles</option>
            {hotels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.nombre}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span className="font-mono tabular-nums">
            Mostrando {filteredRequests.length} de {solicitudes.length} solicitudes
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setTypeFilter('all');
                setHotelFilter('all');
              }}
              className="inline-flex items-center gap-1 text-teal-800 font-medium hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar filtros
            </button>
          )}
        </div>
      </section>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3 text-xs font-medium text-rose-800">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Cerrar aviso"
            className="text-rose-700 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Bell className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-900">
            {hasFilters ? 'Sin solicitudes con estos filtros' : 'Aún no hay solicitudes registradas'}
          </h3>
          <p className="text-sm text-slate-600">
            {hasFilters
              ? 'Ajusta los filtros o registra una nueva petición de huésped.'
              : 'Usa el botón "Registrar solicitud" para agregar la primera petición.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredRequests.map((req) => {
            const room = roomById.get(req.roomId);
            const hotelName = room ? hotelById.get(room.hotelId)?.nombre ?? room.hotelId : '—';
            const typeMeta = GUEST_REQUEST_TYPE_META[req.tipo] ?? GUEST_REQUEST_TYPE_META.otro;
            const isPending = req.estado === 'pendiente';
            const canManageDetails = !req.ownerId || req.ownerId === currentUserId;

            return (
              <article
                key={req.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          Hab. {room?.numero ?? '—'}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">
                          {hotelName} · {room?.edificio ?? '—'} · P{room?.piso ?? '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`w-2 h-2 rounded-full ${typeMeta.swatchClass}`} />
                        <span className={`text-xs font-semibold ${typeMeta.textClass}`}>
                          {typeMeta.label}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatShortDate(req.fecha)}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                        isPending ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {isPending ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      {isPending ? 'Pendiente' : 'Atendida'}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{req.descripcion}</p>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  {confirmDeleteId === req.id ? (
                    <div className="flex items-center gap-2 w-full justify-between">
                      <span className="text-xs font-medium text-rose-800">
                        ¿Eliminar esta solicitud?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={deletingId === req.id}
                          className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(req.id)}
                          disabled={deletingId === req.id}
                          className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
                        >
                          {deletingId === req.id ? 'Eliminando...' : 'Confirmar'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {canManageDetails ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(req.id)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Eliminar
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Registrada por otro usuario
                        </span>
                      )}

                      <div className="flex items-center gap-2">
                        {canManageDetails && (
                          <button
                            type="button"
                            onClick={() => openEditModal(req)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Editar
                          </button>
                        )}
                        {isPending ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(req.id, 'atendida')}
                            className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors cursor-pointer"
                          >
                            Marcar como atendida
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(req.id, 'pendiente')}
                            className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                          >
                            Reabrir solicitud
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Request Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45"
          role="dialog"
          aria-modal="true"
          aria-labelledby="request-modal-title"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="request-modal-title" className="text-base font-bold text-slate-900">
                {editingRequestId
                  ? 'Editar solicitud de huésped'
                  : 'Registrar solicitud de huésped'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar modal"
                className="p-1.5 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {formError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="request-room-autocomplete"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Habitación
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="request-room-autocomplete"
                    type="text"
                    autoComplete="off"
                    role="combobox"
                    aria-expanded={roomSuggestionsOpen}
                    aria-controls="request-room-listbox"
                    aria-autocomplete="list"
                    value={roomSearch}
                    onFocus={() => setRoomSuggestionsOpen(true)}
                    onBlur={() => {
                      window.setTimeout(() => setRoomSuggestionsOpen(false), 150);
                    }}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setRoomSearch(nextVal);
                      setRoomSuggestionsOpen(true);
                      setHighlightedRoomIdx(0);
                      setFormError(null);
                      // Clear previous selection whenever text diverges from it
                      if (selectedRoom && nextVal.trim() !== selectedRoom.numero) {
                        setSelectedRoomId('');
                      } else if (!nextVal.trim()) {
                        setSelectedRoomId('');
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!roomSuggestionsOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                        setRoomSuggestionsOpen(true);
                        return;
                      }
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setHighlightedRoomIdx((idx) =>
                          modalRooms.length === 0 ? 0 : (idx + 1) % modalRooms.length
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setHighlightedRoomIdx((idx) =>
                          modalRooms.length === 0
                            ? 0
                            : (idx - 1 + modalRooms.length) % modalRooms.length
                        );
                      } else if (e.key === 'Enter' && roomSuggestionsOpen && modalRooms.length > 0) {
                        e.preventDefault();
                        const chosen = modalRooms[highlightedRoomIdx] ?? modalRooms[0];
                        if (chosen) selectRoomOption(chosen.id);
                      } else if (e.key === 'Escape') {
                        setRoomSuggestionsOpen(false);
                      }
                    }}
                    placeholder="Escribe el número (ej. 1602, 416, 2058) o edificio..."
                    className={`w-full h-10 pl-9 pr-9 text-sm bg-white border rounded-lg font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none ${
                      selectedRoom
                        ? 'border-teal-600 focus:border-teal-700'
                        : 'border-slate-300 focus:border-teal-700'
                    }`}
                    required
                  />
                  {roomSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setRoomSearch('');
                        setSelectedRoomId('');
                        setHighlightedRoomIdx(0);
                        setRoomSuggestionsOpen(true);
                      }}
                      aria-label="Limpiar habitación"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}

                  {roomSuggestionsOpen && (
                    <div
                      id="request-room-listbox"
                      role="listbox"
                      aria-label="Sugerencias de habitaciones"
                      className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
                    >
                      {modalRooms.length === 0 ? (
                        <p className="px-3.5 py-3 text-xs text-slate-500">
                          Sin habitaciones que coincidan con «{roomSearch.trim()}».
                        </p>
                      ) : (
                        <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                          {modalRooms.map((r, idx) => {
                            const isSelected = r.id === selectedRoomId;
                            const isHighlighted = idx === highlightedRoomIdx;
                            return (
                              <li key={r.id} role="option" aria-selected={isSelected}>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onMouseEnter={() => setHighlightedRoomIdx(idx)}
                                  onClick={() => selectRoomOption(r.id)}
                                  className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-teal-50 text-teal-950'
                                      : isHighlighted
                                        ? 'bg-slate-50 text-slate-900'
                                        : 'bg-white text-slate-800 hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-sm font-bold tabular-nums">
                                        {r.numero}
                                      </span>
                                      <span className="text-xs text-slate-600 truncate">
                                        {hotelById.get(r.hotelId)?.nombre ?? r.hotelId} ·{' '}
                                        {r.edificio} · Piso {r.piso}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500 truncate">
                                      Vista: {r.vista}
                                    </p>
                                  </div>
                                  {isSelected && (
                                    <Check className="w-4 h-4 text-teal-700 shrink-0" />
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {selectedRoom ? (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Hab. <strong className="font-mono tabular-nums">{selectedRoom.numero}</strong>{' '}
                      · {hotelById.get(selectedRoom.hotelId)?.nombre ?? selectedRoom.hotelId} ·{' '}
                      {selectedRoom.edificio} · Piso {selectedRoom.piso}
                    </span>
                  </p>
                ) : (
                  roomSearch.trim().length > 0 &&
                  !roomSuggestionsOpen && (
                    <p className="text-[11px] text-amber-700">
                      Selecciona una habitación de la lista de sugerencias.
                    </p>
                  )
                )}
              </div>

              <div className={editingRequestId ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Tipo</label>
                  <select
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value as GuestRequestType)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {GUEST_REQUEST_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {GUEST_REQUEST_TYPE_META[t].label}
                      </option>
                    ))}
                  </select>
                </div>

                {editingRequestId && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Estado</label>
                    <select
                      value={estado}
                      onChange={(e) => setEstado(e.target.value as GuestRequestStatus)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="pendiente">Pendiente</option>
                      <option value="atendida">Atendida</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">Descripción</label>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {descripcion.length}/{GUEST_REQUEST_LIMITS.maxDescriptionLength}
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={GUEST_REQUEST_LIMITS.maxDescriptionLength}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Ej. Cambio a piso alto, revisión de A/C, toallas extra o extensión de estancia..."
                  className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg resize-none"
                  required
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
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
                    : editingRequestId
                      ? 'Guardar cambios'
                      : 'Guardar solicitud'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
