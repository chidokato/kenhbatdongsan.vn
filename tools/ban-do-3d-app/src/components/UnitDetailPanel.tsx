import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Expand,
  Home,
  Phone,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';
import { MergedUnit, ProjectConfig } from '../types';
import { apiSubmitLead, STATUS_META } from '../services/storageService';

interface UnitDetailPanelProps {
  projectId: string;
  unit: MergedUnit | null;
  config: ProjectConfig;
  onClose: () => void;
}

const FALLBACK_SVG = './images/default-floorplan.svg';

export const UnitDetailPanel: React.FC<UnitDetailPanelProps> = ({
  projectId,
  unit,
  config,
  onClose,
}) => {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Lead form state
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadNote, setLeadNote] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadFeedback, setLeadFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const imageCandidates = useMemo(() => {
    if (!unit) return [FALLBACK_SVG];
    const list: string[] = [];
    if (unit.floorplan_url && unit.floorplan_url.trim()) {
      list.push(unit.floorplan_url.trim());
    }
    list.push(`./images/units/${unit.code}.jpg`);
    list.push('./images/vinhomes-king-park-phoi-canh-3d.jpg');
    list.push(FALLBACK_SVG);
    return Array.from(new Set(list));
  }, [unit]);

  useEffect(() => {
    setCandidateIndex(0);
    setLightboxOpen(false);
    setLeadFeedback(null);
    if (unit) {
      setLeadNote(`Quan tâm Lô ${unit.code} (${unit.building} • ${unit.area})`);
    }
  }, [unit?.code, unit?.building, unit?.area]);

  if (!unit) return null;

  const isContactMode = config.price_mode === 'contact_to_view';
  const statusMeta = STATUS_META[unit.status];
  const currentImgSrc = imageCandidates[Math.min(candidateIndex, imageCandidates.length - 1)];
  const sanitizedPhone = (config.hotline || '').replace(/[^0-9+]/g, '');

  const typeDotColor =
    unit.type.toLowerCase().includes('shophouse')
      ? '#2563eb'
      : unit.type.toLowerCase().includes('song lập')
      ? '#8b5cf6'
      : unit.type.toLowerCase().includes('đơn lập')
      ? '#f43f5e'
      : '#facc15';

  const handleImageError = () => {
    if (candidateIndex < imageCandidates.length - 1) {
      setCandidateIndex((i) => i + 1);
    }
  };

  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadFeedback(null);
    setLeadSubmitting(true);
    try {
      const res = await apiSubmitLead(projectId, {
        unit_code: unit.code,
        name: leadName,
        phone: leadPhone,
        note: leadNote,
      });
      setLeadFeedback({ type: 'success', text: res.message });
      setLeadName('');
      setLeadPhone('');
    } catch (err) {
      setLeadFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không gửi được yêu cầu.',
      });
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <>
      <aside className="fixed inset-x-0 bottom-0 md:inset-x-auto md:top-[122px] md:right-3 md:bottom-3 z-30 flex flex-col w-full md:w-[380px] max-h-[66dvh] md:max-h-none rounded-t-2xl md:rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden overscroll-contain">
        {/* Mobile drag handle */}
        <div className="md:hidden flex justify-center pt-2 pb-1 bg-white">
          <span className="h-1 w-10 rounded-full bg-slate-300" />
        </div>

        {/* Scrollable Content matching Image 3 layout */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3.5 relative">
          {/* Close button floating cleanly top-right */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết căn"
            className="absolute right-5 top-5 z-10 rounded-full bg-white/95 p-1.5 text-slate-600 shadow-md border border-slate-200 hover:bg-slate-100 hover:text-slate-900 transition"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Hero Architectural Image */}
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
          >
            <img
              src={currentImgSrc}
              alt={`Phối cảnh ${unit.code}`}
              onError={handleImageError}
              className="h-44 w-full object-cover transition duration-300 group-hover:scale-105"
            />
            <span className="absolute left-2.5 bottom-2 rounded-lg bg-slate-900/80 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
              {unit.house_model || unit.type} • Phối cảnh
            </span>
            <span className="absolute right-2.5 bottom-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              <Expand className="h-3 w-3" />
              Phóng to
            </span>
          </button>

          {/* Title Header */}
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: typeDotColor }}
              />
              <span>
                {unit.type} · {unit.building}
              </span>
            </div>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900 tracking-tight">
              Lô {unit.code}
            </h2>
          </div>

          {/* 6 Parcel Specs Cards (matching Image 3) */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="text-[11px] text-slate-500">Diện tích đất</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">{unit.area}</div>
            </div>

            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="text-[11px] text-slate-500">Mặt đường</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 truncate">
                {unit.street || '--'}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="text-[11px] text-slate-500">Lộ giới</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 truncate">
                {unit.road_width || '--'}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="text-[11px] text-slate-500">Loại hình</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 truncate">
                {unit.type}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="text-[11px] text-slate-500">Tình trạng</div>
              <div className="mt-0.5 text-xs font-bold text-slate-900">
                {isContactMode ? 'Liên hệ để kiểm tra' : statusMeta.label}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
              <div className="text-[11px] text-slate-500">Giá bán</div>
              <div className="mt-0.5 text-sm font-bold text-blue-700">
                {isContactMode ? 'Liên hệ' : unit.price}
              </div>
            </div>
          </div>

          {/* Section: Mẫu nhà điển hình (matching Image 3) */}
          <div className="pt-1 border-t border-slate-100 space-y-2">
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Home className="h-4 w-4 text-orange-600" />
              <span>Mẫu nhà điển hình</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Mẫu</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.house_model || 'K3A-LKA · Liền kề'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Kích thước lô</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.lot_size || '5 × 12 m'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Diện tích xây dựng</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.build_area || '48,7 – 48,9 m²'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Tổng diện tích sàn</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.total_floor_area || '233,7 – 243,9 m²'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Biến thể</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.variant || 'A, B'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Số tầng</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.floors_count || '5 tầng'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Phong cách</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.arch_style || 'Tân cổ điển'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Hướng cửa</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                  {unit.direction}
                </div>
              </div>
            </div>
          </div>

          {unit.note && (
            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
              <p className="text-xs leading-relaxed text-slate-700">{unit.note}</p>
            </div>
          )}

          {/* Direct Web Lead Registration Form */}
          <form
            onSubmit={handleSubmitLead}
            className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2"
          >
            <div className="text-xs font-extrabold text-emerald-950">
              Nhận Bảng Giá & Check Trực Tiếp Lô {unit.code}
            </div>
            <div className="grid grid-cols-1 gap-2">
              <input
                type="text"
                required
                value={leadName}
                onChange={(e) => setLeadName(e.target.value)}
                placeholder="Họ và tên anh/chị..."
                className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              />
              <input
                type="tel"
                required
                value={leadPhone}
                onChange={(e) => setLeadPhone(e.target.value)}
                placeholder="Số điện thoại / Zalo nhận bảng giá..."
                className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {leadFeedback && (
              <div
                className={`flex items-start gap-1.5 rounded-lg p-2 text-[11px] font-medium ${
                  leadFeedback.type === 'success'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-red-100 text-red-800'
                }`}
              >
                {leadFeedback.type === 'success' && (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                )}
                <span>{leadFeedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={leadSubmitting}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 transition"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{leadSubmitting ? 'Đang gửi...' : 'Gửi yêu cầu báo giá'}</span>
            </button>
          </form>
        </div>

        {/* Sticky Bottom CTA Buttons */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 bg-white p-3">
          <a
            href={`tel:${sanitizedPhone}`}
            target="_top"
            className="flex items-center justify-center gap-2 rounded-xl bg-red-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-red-700 transition"
          >
            <Phone className="h-4 w-4" />
            <span>{config.hotline}</span>
          </a>

          <a
            href={config.zalo_url || `https://zalo.me/${sanitizedPhone}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 transition"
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
              {config.project_name} • Lô {unit.code} ({unit.area} • {unit.building})
            </div>
          </div>
        </div>
      )}
    </>
  );
};
