import { RISK_LEGEND_ITEMS } from '../utils/riskColors';

export function MapLegend() {
  return (
    <div className="bg-white/95 backdrop-blur-sm rounded-lg border border-slate-200 shadow-sm px-2.5 py-1.5 text-[10px]">
      <div className="font-semibold text-slate-700 uppercase tracking-wider mb-1">
        Risk Legend
      </div>
      <div className="grid grid-cols-3 gap-x-2.5 gap-y-0.5">
        {RISK_LEGEND_ITEMS.map((item) => (
          <div key={item.label} className="flex items-center gap-1" title={item.description}>
            <span
              className="h-2 w-2 rounded-full shrink-0 border border-white shadow-2xs"
              style={{ backgroundColor: item.color }}
            />
            <span className="text-slate-700 font-medium whitespace-nowrap">
              {item.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
