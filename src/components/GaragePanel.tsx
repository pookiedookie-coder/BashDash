import { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Save } from 'lucide-react';
import {
  ACCENT_SWATCHES,
  CHASSIS_CATALOG,
  ChassisId,
  computeVehicleStats,
  DEFAULT_VEHICLE,
  GlowId,
  LiveryId,
  PAINT_SWATCHES,
  PaintFinish,
  RimId,
  SpoilerId,
  VehicleConfig,
} from '../../shared/types';

type GarageSection = 'chassis' | 'paint' | 'aero';

interface GaragePanelProps {
  vehicle: VehicleConfig;
  onChange: (next: VehicleConfig) => void;
  onSave: () => void;
  saving: boolean;
  savedLabel: string | null;
  signedIn: boolean;
}

export function GaragePanel({
  vehicle,
  onChange,
  onSave,
  saving,
  savedLabel,
  signedIn,
}: GaragePanelProps) {
  const [section, setSection] = useState<GarageSection>('chassis');
  const [collapsed, setCollapsed] = useState(false);
  const stats = computeVehicleStats(vehicle);

  const update = <K extends keyof VehicleConfig>(key: K, value: VehicleConfig[K]) => {
    onChange({ ...vehicle, [key]: value });
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-16 z-10 flex flex-col justify-between p-5">
      {/* Minimal top row: Vehicle Name + Performance Telemetry */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="pointer-events-auto rounded-xl border border-white/10 bg-[#0B0F17]/90 px-5 py-3.5">
          <input
            type="text"
            maxLength={28}
            value={vehicle.vehicleName}
            onChange={(e) => update('vehicleName', e.target.value)}
            aria-label="Vehicle name"
            className="font-display w-56 bg-transparent text-xl font-bold text-white focus:outline-none focus:ring-0"
          />
          <div className="mt-0.5 text-xs text-slate-400">
            {CHASSIS_CATALOG[vehicle.chassis].name} · {CHASSIS_CATALOG[vehicle.chassis].role} · Drag car to inspect
          </div>
        </div>

        <div className="pointer-events-auto grid grid-cols-4 gap-5 rounded-xl border border-white/10 bg-[#0B0F17]/90 px-5 py-3">
          {[
            { label: 'Top Speed', value: `${stats.topSpeedKmh}`, unit: 'km/h' },
            { label: 'Accel', value: `${stats.acceleration}`, unit: '/100' },
            { label: 'Handling', value: `${stats.handling}`, unit: '/100' },
            { label: 'Nitro', value: `${stats.nitroPower}`, unit: '/100' },
          ].map((s) => (
            <div key={s.label}>
              <div className="text-[11px] font-medium text-slate-400">{s.label}</div>
              <div className="font-mono-tabular mt-0.5 text-base font-bold text-white">
                {s.value}
                <span className="ml-0.5 text-[11px] font-normal text-slate-500">{s.unit}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Unified Collapsible Bottom Customization Dock */}
      <div className="mx-auto flex w-full max-w-[920px] flex-col items-center">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0B0F17]/92 px-3 py-1 text-xs font-medium text-slate-300 transition-colors hover:text-white"
        >
          {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {collapsed ? 'Show Controls' : 'Hide Controls'}
        </button>

        {!collapsed && (
          <div className="pointer-events-auto w-full rounded-xl border border-white/10 bg-[#0B0F17]/94 p-4">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-1 rounded-lg bg-[#121826] p-1">
                {(
                  [
                    { id: 'chassis', label: 'Chassis' },
                    { id: 'paint', label: 'Paint & Livery' },
                    { id: 'aero', label: 'Aero & Wheels' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSection(t.id)}
                    className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      section === t.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2.5">
                {savedLabel && <span className="text-xs text-emerald-400">{savedLabel}</span>}
                <button
                  type="button"
                  onClick={() => onChange({ ...DEFAULT_VEHICLE })}
                  className="flex items-center gap-1 whitespace-nowrap rounded-md border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={onSave}
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : signedIn ? 'Save to Cloud' : 'Save Locally'}
                </button>
              </div>
            </div>

            {section === 'chassis' && (
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                {(Object.keys(CHASSIS_CATALOG) as ChassisId[]).map((id) => {
                  const meta = CHASSIS_CATALOG[id];
                  const active = vehicle.chassis === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update('chassis', id)}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        active
                          ? 'border-amber-500 bg-amber-500/12 text-white'
                          : 'border-white/10 bg-[#121826]/70 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="font-display text-sm font-bold">{meta.name}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{meta.role}</div>
                      <div className="font-mono-tabular mt-2 text-[11px] text-amber-400">
                        {meta.baseStats.topSpeedKmh} km/h
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {section === 'paint' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <div className="mb-2 text-[11px] font-semibold text-slate-400">Body Paint</div>
                  <div className="flex flex-wrap gap-2">
                    {PAINT_SWATCHES.map((s) => (
                      <button
                        key={s.hex}
                        type="button"
                        title={s.name}
                        onClick={() => update('paintColor', s.hex)}
                        className={`h-7 w-7 rounded-md border-2 transition-transform hover:scale-105 ${
                          vehicle.paintColor.toLowerCase() === s.hex.toLowerCase()
                            ? 'border-white ring-1 ring-amber-400'
                            : 'border-white/15'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-semibold text-slate-400">Livery Accent</div>
                  <div className="flex flex-wrap gap-2">
                    {ACCENT_SWATCHES.map((s) => (
                      <button
                        key={s.hex}
                        type="button"
                        title={s.name}
                        onClick={() => update('accentColor', s.hex)}
                        className={`h-7 w-7 rounded-md border-2 transition-transform hover:scale-105 ${
                          vehicle.accentColor.toLowerCase() === s.hex.toLowerCase()
                            ? 'border-white ring-1 ring-amber-400'
                            : 'border-white/15'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Finish</div>
                    <div className="flex flex-col gap-1">
                      {(['metallic', 'gloss', 'matte'] as PaintFinish[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => update('finish', f)}
                          className={`rounded border px-2 py-1 text-left text-xs font-medium capitalize ${
                            vehicle.finish === f
                              ? 'border-amber-500 bg-amber-500/15 text-white'
                              : 'border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Livery</div>
                    <div className="flex flex-col gap-1">
                      {(
                        [
                          { id: 'clean', label: 'Clean' },
                          { id: 'stripes', label: 'Stripes' },
                          { id: 'flash', label: 'Flash' },
                          { id: 'apex', label: 'Apex V' },
                        ] as Array<{ id: LiveryId; label: string }>
                      ).map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => update('livery', l.id)}
                          className={`rounded border px-2 py-1 text-left text-xs font-medium ${
                            vehicle.livery === l.id
                              ? 'border-amber-500 bg-amber-500/15 text-white'
                              : 'border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {section === 'aero' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <div className="mb-2 text-[11px] font-semibold text-slate-400">Rear Spoiler</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'None' },
                        { id: 'lip', label: 'Lip' },
                        { id: 'gt_wing', label: 'GT Wing' },
                        { id: 'twin', label: 'Twin Tower' },
                      ] as Array<{ id: SpoilerId; label: string }>
                    ).map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => update('spoiler', sp.id)}
                        className={`rounded-md border px-2.5 py-2 text-xs font-semibold ${
                          vehicle.spoiler === sp.id
                            ? 'border-amber-500 bg-amber-500/15 text-white'
                            : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-semibold text-slate-400">Wheel Rims</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'alloy', label: 'Alloy' },
                        { id: 'deep_dish', label: 'Chrome Dish' },
                        { id: 'carbon', label: 'Carbon' },
                        { id: 'gold_rally', label: 'Gold Rally' },
                      ] as Array<{ id: RimId; label: string }>
                    ).map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() => update('rims', rm.id)}
                        className={`rounded-md border px-2.5 py-2 text-xs font-semibold ${
                          vehicle.rims === rm.id
                            ? 'border-amber-500 bg-amber-500/15 text-white'
                            : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {rm.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-semibold text-slate-400">Exhaust & Underglow</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'off', label: 'Off', hex: '#334155' },
                        { id: 'amber', label: 'Amber', hex: '#f59e0b' },
                        { id: 'cyan', label: 'Cyan', hex: '#06b6d4' },
                        { id: 'crimson', label: 'Red', hex: '#ef4444' },
                        { id: 'emerald', label: 'Green', hex: '#10b981' },
                      ] as Array<{ id: GlowId; label: string; hex: string }>
                    ).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => update('glowColor', g.id)}
                        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-semibold ${
                          vehicle.glowColor === g.id
                            ? 'border-amber-500 bg-amber-500/15 text-white'
                            : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: g.hex }} />
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
