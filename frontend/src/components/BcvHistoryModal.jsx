import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  Copy,
  Check,
  Download,
  FileSpreadsheet,
  ArrowUpDown,
  Search,
  Info
} from 'lucide-react';

export const BcvHistoryModal = ({ isOpen, onClose }) => {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filtros
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortDesc, setSortDesc] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [copied, setCopied] = useState(false);

  // Cargar JSON histórico bajo demanda al abrir el modal
  useEffect(() => {
    if (!isOpen) return;
    if (records.length > 0) return;

    let isMounted = true;
    const loadHistory = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/tasas_bcv_historico.json');
        if (!res.ok) throw new Error('No se pudo cargar el histórico del BCV');
        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('El archivo histórico no contiene registros válidos');
        }
        if (isMounted) {
          setRecords(data);
          // Rango por defecto: últimos 30 días disponibles
          const lastFecha = data[data.length - 1].fecha;
          const lastDt = new Date(`${lastFecha}T00:00:00`);
          const startDt = new Date(lastDt);
          startDt.setDate(startDt.getDate() - 30);
          const defaultStart = startDt.toISOString().split('T')[0];
          const firstFecha = data[0].fecha;

          setEndDate(lastFecha);
          setStartDate(defaultStart < firstFecha ? firstFecha : defaultStart);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message || 'Error al cargar los datos históricos');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadHistory();
    return () => {
      isMounted = false;
    };
  }, [isOpen, records.length]);

  // Cerrar con tecla Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const minDate = records.length > 0 ? records[0].fecha : '2020-01-01';
  const maxDate = records.length > 0 ? records[records.length - 1].fecha : '2026-12-31';

  // Calcular variación diaria sobre el dataset ordenado ascendentemente
  const enrichedRecords = useMemo(() => {
    return records.map((rec, idx) => {
      const prev = idx > 0 ? records[idx - 1] : null;
      let varPct = null;
      if (prev && prev.usd > 0) {
        varPct = ((rec.usd - prev.usd) / prev.usd) * 100;
      }
      return { ...rec, varPct };
    });
  }, [records]);

  // Aplicar filtro de fechas y orden
  const filteredRecords = useMemo(() => {
    const filtered = enrichedRecords.filter((r) => {
      if (startDate && r.fecha < startDate) return false;
      if (endDate && r.fecha > endDate) return false;
      return true;
    });
    return sortDesc ? [...filtered].reverse() : filtered;
  }, [enrichedRecords, startDate, endDate, sortDesc]);

  // Resetear límite visible cuando cambia el filtro
  useEffect(() => {
    setVisibleLimit(100);
  }, [startDate, endDate, sortDesc]);

  // Estadísticas rápidas del rango filtrado
  const stats = useMemo(() => {
    if (filteredRecords.length === 0) return null;
    let minUsd = Infinity;
    let maxUsd = -Infinity;
    for (const r of filteredRecords) {
      if (r.usd < minUsd) minUsd = r.usd;
      if (r.usd > maxUsd) maxUsd = r.usd;
    }
    const latest = sortDesc ? filteredRecords[0] : filteredRecords[filteredRecords.length - 1];
    return {
      count: filteredRecords.length,
      minUsd,
      maxUsd,
      latestUsd: latest.usd,
      latestDate: latest.fecha
    };
  }, [filteredRecords, sortDesc]);

  // Accesos rápidos de fechas
  const applyPreset = (preset) => {
    if (records.length === 0) return;
    const lastFecha = records[records.length - 1].fecha;
    const firstFecha = records[0].fecha;
    const lastDt = new Date(`${lastFecha}T00:00:00`);

    if (preset === 'all') {
      setStartDate(firstFecha);
      setEndDate(lastFecha);
      return;
    }
    if (preset === 'year') {
      const year = lastFecha.slice(0, 4);
      const startOfYear = `${year}-01-01`;
      setStartDate(startOfYear < firstFecha ? firstFecha : startOfYear);
      setEndDate(lastFecha);
      return;
    }
    const days = preset === '7d' ? 7 : 30;
    const dt = new Date(lastDt);
    dt.setDate(dt.getDate() - days);
    const iso = dt.toISOString().split('T')[0];
    setStartDate(iso < firstFecha ? firstFecha : iso);
    setEndDate(lastFecha);
  };

  const formatRate = (val) => {
    if (val === null || val === undefined || isNaN(val)) return '—';
    const num = Number(val);
    if (num < 1) return num.toFixed(4);
    return num.toLocaleString('es-VE', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  };

  const formatDateDisplay = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  };

  // Copiar tabla filtrada (TSV compatible con Excel / Google Sheets / WhatsApp)
  const handleCopyTable = async () => {
    if (filteredRecords.length === 0) return;
    const header = 'Fecha\tDólar BCV (Bs/USD)\tEuro BCV (Bs/EUR)\tVariación (%)';
    const lines = filteredRecords.map((r) => {
      const usdStr = Number(r.usd).toFixed(4);
      const eurStr = r.eur !== null && r.eur !== undefined ? Number(r.eur).toFixed(4) : '';
      const varStr = r.varPct !== null ? `${r.varPct >= 0 ? '+' : ''}${r.varPct.toFixed(2)}%` : '0.00%';
      return `${formatDateDisplay(r.fecha)}\t${usdStr}\t${eurStr}\t${varStr}`;
    });
    const text = [header, ...lines].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback para navegadores móviles antiguos
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  // Descargar CSV con BOM UTF-8 para compatibilidad directa con Excel
  const handleDownloadCsv = () => {
    if (filteredRecords.length === 0) return;
    const header = 'Fecha,Tasa Dolar BCV (Bs/USD),Tasa Euro BCV (Bs/EUR),Variacion Diaria (%)';
    const rows = filteredRecords.map((r) => {
      const usdStr = Number(r.usd).toFixed(4);
      const eurStr = r.eur !== null && r.eur !== undefined ? Number(r.eur).toFixed(4) : '';
      const varStr = r.varPct !== null ? `${r.varPct.toFixed(2)}%` : '0.00%';
      return `${r.fecha},${usdStr},${eurStr},${varStr}`;
    });
    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Historico_BCV_${startDate || 'inicio'}_a_${endDate || 'fin'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  const visibleRows = filteredRecords.slice(0, visibleLimit);

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(2, 6, 23, 0.84)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '860px',
          maxHeight: '90vh',
          overflowY: 'auto',
          marginTop: '20px',
          display: 'flex',
          flexDirection: 'column',
          background: 'linear-gradient(155deg, rgba(15, 23, 42, 0.97) 0%, rgba(6, 10, 18, 0.99) 100%)',
          border: '1.5px solid rgba(251, 191, 36, 0.45)',
          borderRadius: '20px',
          boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85), 0 0 35px rgba(251, 191, 36, 0.18)'
        }}
      >
        {/* HEADER */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          flexShrink: 0
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{
                background: 'rgba(251, 191, 36, 0.15)',
                border: '1px solid rgba(251, 191, 36, 0.35)',
                color: '#fbbf24',
                padding: '0.2rem 0.55rem',
                borderRadius: '6px',
                fontSize: '0.7rem',
                fontWeight: 800,
                textTransform: 'uppercase'
              }}>
                Serie Oficial BCV
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Bolívares Digitales (Bs.D)
              </span>
            </div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff', margin: '0.35rem 0 0 0' }}>
              📊 Histórico del Dólar y Euro BCV
            </h2>
          </div>

          {/* BOTÓN SUPERIOR DE CERRAR RESALTADO (AMARILLO DORADO) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            title="Cerrar ventana (Esc)"
            className="text-yellow-400 bg-yellow-500/20 hover:bg-yellow-500/40 border border-yellow-500/50 rounded-xl p-2 transition-all duration-200 shadow-lg shadow-yellow-500/20"
            style={{
              background: 'rgba(255, 215, 0, 0.18)',
              border: '1.5px solid rgba(255, 215, 0, 0.65)',
              color: '#FFD700',
              borderRadius: '12px',
              width: '38px',
              height: '38px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 0 16px rgba(255, 215, 0, 0.35)',
              transition: 'all 0.2s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 215, 0, 0.4)';
              e.currentTarget.style.color = '#ffffff';
              e.currentTarget.style.boxShadow = '0 0 25px rgba(255, 215, 0, 0.7)';
              e.currentTarget.style.transform = 'scale(1.08)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255, 215, 0, 0.18)';
              e.currentTarget.style.color = '#FFD700';
              e.currentTarget.style.boxShadow = '0 0 16px rgba(255, 215, 0, 0.35)';
              e.currentTarget.style.transform = 'scale(1)';
            }}
          >
            <X size={22} strokeWidth={2.5} />
          </button>
        </div>

        {/* CONTROLES DE FILTRO */}
        <div style={{
          padding: '1rem 1.5rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          background: 'rgba(15, 23, 42, 0.45)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem'
        }}>
          {/* Inputs de fecha + Presets */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: '0.75rem'
          }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.25rem', fontWeight: 600 }}>
                  <Calendar size={12} style={{ display: 'inline', marginRight: '4px', verticalAlign: '-1px' }} />
                  Fecha Inicio
                </label>
                <input
                  type="date"
                  value={startDate}
                  min={minDate}
                  max={endDate || maxDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  style={{
                    background: 'rgba(6, 10, 18, 0.85)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#ffffff',
                    padding: '0.45rem 0.7rem',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    colorScheme: 'dark'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.25rem', fontWeight: 600 }}>
                  <Calendar size={12} style={{ display: 'inline', marginRight: '4px', verticalAlign: '-1px' }} />
                  Fecha Fin
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || minDate}
                  max={maxDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  style={{
                    background: 'rgba(6, 10, 18, 0.85)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#ffffff',
                    padding: '0.45rem 0.7rem',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    colorScheme: 'dark'
                  }}
                />
              </div>
            </div>

            {/* Accesos Rápidos */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {[
                { key: '7d', label: '7 días' },
                { key: '30d', label: '30 días' },
                { key: 'year', label: 'Año actual' },
                { key: 'all', label: 'Todo' }
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  style={{
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    color: '#e2e8f0',
                    padding: '0.4rem 0.7rem',
                    borderRadius: '8px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Barra de Acciones: Copiar, CSV, Excel + Resumen */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem'
          }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span>
                Registros: <strong style={{ color: '#ffffff' }}>{filteredRecords.length.toLocaleString()}</strong>
              </span>
              {stats && (
                <>
                  <span style={{ color: 'rgba(255,255,255,0.2)' }}>|</span>
                  <span>
                    Mín: <strong className="font-mono" style={{ color: 'var(--color-primary)' }}>Bs. {formatRate(stats.minUsd)}</strong>
                  </span>
                  <span>
                    Máx: <strong className="font-mono" style={{ color: '#fbbf24' }}>Bs. {formatRate(stats.maxUsd)}</strong>
                  </span>
                </>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setSortDesc((prev) => !prev)}
                style={{
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#cbd5e1',
                  padding: '0.42rem 0.7rem',
                  borderRadius: '8px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
                title="Cambiar orden cronológico"
              >
                <ArrowUpDown size={13} />
                {sortDesc ? 'Más reciente' : 'Más antiguo'}
              </button>

              <button
                type="button"
                onClick={handleCopyTable}
                disabled={filteredRecords.length === 0}
                style={{
                  background: copied ? 'rgba(0, 245, 155, 0.18)' : 'rgba(255, 255, 255, 0.07)',
                  border: copied ? '1px solid rgba(0, 245, 155, 0.5)' : '1px solid rgba(255, 255, 255, 0.15)',
                  color: copied ? 'var(--color-primary)' : '#ffffff',
                  padding: '0.42rem 0.8rem',
                  borderRadius: '8px',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: filteredRecords.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: filteredRecords.length === 0 ? 0.5 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? '¡Copiado!' : 'Copiar Tabla'}
              </button>

              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={filteredRecords.length === 0}
                style={{
                  background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.22) 0%, rgba(245, 158, 11, 0.16) 100%)',
                  border: '1px solid rgba(251, 191, 36, 0.5)',
                  color: '#fde047',
                  padding: '0.42rem 0.85rem',
                  borderRadius: '8px',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: filteredRecords.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: filteredRecords.length === 0 ? 0.5 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                <Download size={14} />
                Descargar CSV
              </button>

              <a
                href="/Tasas_BCV_2017_2026.xlsx"
                download="Tasas_BCV_2017_2026.xlsx"
                style={{
                  background: 'rgba(0, 245, 155, 0.1)',
                  border: '1px solid rgba(0, 245, 155, 0.35)',
                  color: 'var(--color-primary)',
                  padding: '0.42rem 0.75rem',
                  borderRadius: '8px',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
                title="Descargar libro Excel original completo con notas metodológicas"
              >
                <FileSpreadsheet size={14} />
                Excel (.xlsx)
              </a>
            </div>
          </div>
        </div>

        {/* TABLA DE RESULTADOS */}
        <div style={{ flex: 1, overflowY: 'auto', minHeight: '240px' }}>
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Cargando serie histórica del BCV...
            </div>
          ) : error ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: '#f87171' }}>
              ⚠️ {error}
            </div>
          ) : filteredRecords.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Search size={28} style={{ margin: '0 auto 0.6rem auto', opacity: 0.5 }} />
              <div>No hay registros del BCV para el rango de fechas seleccionado.</div>
            </div>
          ) : (
            <>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{
                    position: 'sticky',
                    top: 0,
                    zIndex: 2,
                    background: '#0b1222',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
                  }}>
                    <th style={{ textAlign: 'left', padding: '0.75rem 1.25rem', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Fecha Valor
                    </th>
                    <th style={{ textAlign: 'right', padding: '0.75rem 1rem', color: 'var(--color-primary)', fontWeight: 700, fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Dólar BCV (Bs/USD)
                    </th>
                    <th style={{ textAlign: 'right', padding: '0.75rem 1rem', color: '#38bdf8', fontWeight: 700, fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Euro BCV (Bs/EUR)
                    </th>
                    <th style={{ textAlign: 'right', padding: '0.75rem 1.25rem', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Var. Diaria
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => {
                    const isUp = row.varPct !== null && row.varPct > 0.001;
                    const isDown = row.varPct !== null && row.varPct < -0.001;
                    return (
                      <tr
                        key={row.fecha}
                        style={{
                          borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                          transition: 'background 0.15s'
                        }}
                      >
                        <td className="font-mono" style={{ padding: '0.65rem 1.25rem', color: '#e2e8f0', fontWeight: 600 }}>
                          {formatDateDisplay(row.fecha)}
                        </td>
                        <td className="font-mono" style={{ padding: '0.65rem 1rem', textAlign: 'right', color: '#ffffff', fontWeight: 700 }}>
                          Bs. {formatRate(row.usd)}
                        </td>
                        <td className="font-mono" style={{ padding: '0.65rem 1rem', textAlign: 'right', color: '#cbd5e1' }}>
                          {row.eur !== null && row.eur !== undefined ? `Bs. ${formatRate(row.eur)}` : '—'}
                        </td>
                        <td className="font-mono" style={{
                          padding: '0.65rem 1.25rem',
                          textAlign: 'right',
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          color: isUp ? '#ef4444' : isDown ? 'var(--color-primary)' : '#94a3b8'
                        }}>
                          {row.varPct === null
                            ? '—'
                            : `${row.varPct > 0 ? '+' : ''}${row.varPct.toFixed(2)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredRecords.length > visibleLimit && (
                <div style={{ padding: '1rem', textAlign: 'center', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 250)}
                    style={{
                      background: 'rgba(255, 255, 255, 0.07)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#ffffff',
                      padding: '0.45rem 1rem',
                      borderRadius: '8px',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Mostrar más registros ({visibleLimit} de {filteredRecords.length})
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* FOOTER METODOLÓGICO Y BOTÓN CERRAR */}
        <div style={{
          padding: '0.9rem 1.5rem',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          background: 'rgba(6, 10, 18, 0.85)',
          fontSize: '0.72rem',
          color: 'var(--text-muted)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flex: '1 1 320px' }}>
            <Info size={13} color="#fbbf24" style={{ flexShrink: 0 }} />
            <span>
              Fuente: BCV (Tipo de Cambio de Referencia). Valores en bolívares actuales (Bs.D). Copiar Tabla y Descargar CSV exportan el rango filtrado completo.
            </span>
          </div>

          {/* BOTÓN INFERIOR DE CERRAR */}
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 rounded-lg font-extrabold text-gray-900 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 transition-all border border-yellow-300 shadow-lg shadow-yellow-500/30"
            style={{
              background: 'linear-gradient(135deg, #facc15 0%, #f59e0b 100%)',
              color: '#111827',
              fontWeight: 800,
              fontSize: '0.86rem',
              padding: '0.5rem 1.5rem',
              borderRadius: '10px',
              border: '1px solid #fde047',
              cursor: 'pointer',
              boxShadow: '0 6px 20px rgba(245, 158, 11, 0.35)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              flexShrink: 0,
              transition: 'all 0.2s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'linear-gradient(135deg, #fde047 0%, #fbbf24 100%)';
              e.currentTarget.style.boxShadow = '0 8px 25px rgba(251, 191, 36, 0.55)';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'linear-gradient(135deg, #facc15 0%, #f59e0b 100%)';
              e.currentTarget.style.boxShadow = '0 6px 20px rgba(245, 158, 11, 0.35)';
              e.currentTarget.style.transform = 'none';
            }}
          >
            <span>Cerrar</span>
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

