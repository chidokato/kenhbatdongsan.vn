import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Expand,
  Layers,
  Maximize,
  MessageCircle,
  Phone,
  Tag,
  X,
} from 'lucide-react';
import { MergedUnit, ProjectConfig } from '../types';
import { STATUS_META } from '../services/storageService';

interface UnitDetailPanelProps {
  unit: MergedUnit | null;
  config: ProjectConfig;
  onClose: () => void;
}

const FALLBACK_SVG = './images/default-floorplan.svg';

export const UnitDetailPanel: React.FC<UnitDetailPanelProps> = ({
  unit,
  config,
  onClose,
}) => {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const imageCandidates = useMemo(() => {
    if (!unit) return [FALLBACK_SVG];
    const list: string[] = [];
    if (unit.floorplan_url && unit.floorplan_url.trim()) {
      list.push(unit.floorplan_url.trim());
    }
    list.push(`./images/units/${unit.code}.jpg`);
    list.push(FALLBACK_SVG);
    return Array.from(new Set(list));
  }, [unit]);

  useEffect(() => {
    setCandidateIndex(0);
    setLightboxOpen(false);
  }, [unit?.code]);

  if (!unit) return null;

  const statusMeta = STATUS_META[unit.status];
  const currentImgSrc = imageCandidates[Math.min(candidateIndex, imageCandidates.length - 1)];
  const sanitizedPhone = (config.hotline || '').replace(/[^0-9+]/g, '');

  const handleImageError = () => {
    if (candidateIndex < imageCandidates.length - 1) {
      setCandidateIndex((i) => i + 1);
    }
  };

  return (
    <>
      {/* Desktop: Right Sidebar 360px | Mobile: Bottom Sheet max 60dvh with overscroll-contain */}
      <aside className="fixed inset-x-0 bottom-0 md:inset-x-auto md:top-[124px] md:right-3 md:bottom-3 z-30 flex flex-col w-full md:w-[360px] max-h-[60dvh] md:max-h-none rounded-t-2xl md:rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden overscroll-contain">
        {/* Mobile drag bar */}
        <div className="md:hidden flex justify-center pt-2 pb-1 bg-white">
          <span className="h-1 w-10 rounded-full bg-slate-300" />
        </div>

        {/* Sticky Panel Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
                {unit.code}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {unit.building} • {unit.type}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết căn"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
          {/* Price Banner */}
          <div className="flex items-center justify-between rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 px-3.5 py-3 border border-blue-100">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wide text-blue-700">
                Giá niêm yết / Tham chiếu
              </div>
              <div className="text-xl font-extrabold text-blue-900 mt-0.5">
                {unit.price}
              </div>
            </div>
            <Tag className="h-6 w-6 text-blue-500" />
          </div>

          {/* Key Specs Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Maximize className="h-3 w-3" />
                <span>Diện tích</span>
              </div>
              <div className="mt-1 text-xs font-bold text-slate-900">{unit.area}</div>
            </div>

            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Compass className="h-3 w-3" />
                <span>Hướng</span>
              </div>
              <div className="mt-1 text-xs font-bold text-slate-900 truncate">
                {unit.direction}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Layers className="h-3 w-3" />
                <span>Tầng</span>
              </div>
              <div className="mt-1 text-xs font-bold text-slate-900">
                Tầng {unit.floor}
              </div>
            </div>
          </div>

          {/* Floorplan Image + Lightbox Trigger */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Mặt bằng & Phối cảnh căn {unit.code}
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
              >
                <Expand className="h-3 w-3" />
                Phóng to
              </button>
            </div>

            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
            >
              <img
                src={currentImgSrc}
                alt={`Mặt bằng căn ${unit.code}`}
                onError={handleImageError}
                className="h-44 w-full object-cover transition duration-300 group-hover:scale-105"
              />
              <span className="absolute right-2 bottom-2 rounded-lg bg-slate-900/75 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                Bấm để xem lớn
              </span>
            </button>
          </div>

          {/* Note */}
          {unit.note && (
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Thông tin nổi bật
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">{unit.note}</p>
            </div>
          )}
        </div>

        {/* Sticky Bottom CTA Buttons */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 bg-white p-3">
          <a
            href={`tel:${sanitizedPhone}`}
            target="_top"
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 transition"
          >
            <Phone className="h-4 w-4" />
            <span>Gọi {config.hotline}</span>
          </a>

          <a
            href={config.zalo_url || `https://zalo.me/${sanitizedPhone}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Nhắn Zalo</span>
          </a>
        </div>
      </aside>

      {/* Fullscreen Image Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute top-4 right-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 transition"
          >
            <X className="h-6 w-6" />
          </button>
          <div
            className="max-h-[90dvh] max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={currentImgSrc}
              alt={`Mặt bằng chi tiết ${unit.code}`}
              onError={handleImageError}
              className="max-h-[82dvh] w-auto object-contain mx-auto"
            />
            <div className="border-t border-slate-100 bg-white px-4 py-2.5 text-center text-xs font-semibold text-slate-700">
              {config.project_name} • Mã căn {unit.code} ({unit.area} • {unit.price})
            </div>
          </div>
        </div>
      )}
    </>
  );
};
