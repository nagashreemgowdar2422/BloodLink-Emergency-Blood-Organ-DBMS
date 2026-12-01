interface BloodGroupChartProps {
  data: {
    blood_group: string;
    available_units: number;
    reserved_units: number;
    allocated_units: number;
  }[];
}

export function BloodGroupInventoryChart({ data }: BloodGroupChartProps) {
  const maxTotal = Math.max(
    4,
    ...data.map((d) => d.available_units + d.reserved_units + d.allocated_units)
  );

  return (
    <div className="bg-white border border-[#E9DDE1] rounded-2xl p-6 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-semibold text-[#24171C]">Blood Group Inventory Distribution</h3>
          <p className="text-xs text-[#7B646C] mt-0.5">Live unit breakdown by ABO/Rh group from PostgreSQL</p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#5E4B52]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#C58F9D]" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#A77C91]" />
            Reserved
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#542B3A]" />
            Allocated
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#D94B52]" />
            Low Stock
          </span>
        </div>
      </div>

      <div className="grid grid-cols-8 gap-3 items-end h-52 pt-4 pb-2 border-b border-[#F3E5E7]">
        {data.map((item) => {
          const total = item.available_units + item.reserved_units + item.allocated_units;
          const availPct = (item.available_units / maxTotal) * 100;
          const resPct = (item.reserved_units / maxTotal) * 100;
          const allocPct = (item.allocated_units / maxTotal) * 100;
          const isLow = item.available_units <= 1;

          return (
            <div key={item.blood_group} className="flex flex-col items-center h-full justify-end group">
              <div className="text-xs font-mono tabular-nums text-[#5E4B52] mb-1.5 font-medium">
                {item.available_units}
                {total > item.available_units ? (
                  <span className="text-[#9E8790]">/{total}</span>
                ) : null}
              </div>
              <div className="w-full max-w-[36px] flex-1 flex flex-col justify-end gap-0.5 bg-[#FAF6F2] rounded-lg p-1 border border-[#EFE4E7] transition-colors group-hover:border-[#C58F9D]">
                {allocPct > 0 && (
                  <div
                    style={{ height: `${allocPct}%` }}
                    title={`${item.blood_group} Allocated: ${item.allocated_units}`}
                    className="w-full bg-[#542B3A] rounded-sm transition-all duration-300"
                  />
                )}
                {resPct > 0 && (
                  <div
                    style={{ height: `${resPct}%` }}
                    title={`${item.blood_group} Reserved: ${item.reserved_units}`}
                    className="w-full bg-[#A77C91] rounded-sm transition-all duration-300"
                  />
                )}
                {availPct > 0 && (
                  <div
                    style={{ height: `${availPct}%` }}
                    title={`${item.blood_group} Available: ${item.available_units}`}
                    className={`w-full rounded-sm transition-all duration-300 ${
                      isLow ? 'bg-[#D94B52]' : 'bg-gradient-to-t from-[#C58F9D] to-[#D6A6B2]'
                    }`}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-8 gap-3 pt-2.5">
        {data.map((item) => (
          <div key={item.blood_group} className="text-center">
            <span className="text-xs font-semibold font-mono text-[#24171C]">{item.blood_group}</span>
            {item.available_units === 0 && (
              <div className="text-[10px] font-semibold text-[#D94B52] mt-0.5">Empty</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

interface RequestStatusChartProps {
  statuses: { status: string; count: number }[];
  urgencies: { urgency: string; count: number }[];
}

export function RequestStatusChart({ statuses, urgencies }: RequestStatusChartProps) {
  const totalRequests = statuses.reduce((acc, s) => acc + s.count, 0);

  const colorForStatus = (status: string) => {
    switch (status) {
      case 'Fulfilled':
        return 'bg-[#1E7F5C]';
      case 'Partially Fulfilled':
        return 'bg-[#C58F9D]';
      case 'Pending':
        return 'bg-[#D94B52]';
      default:
        return 'bg-[#A77C91]';
    }
  };

  const styleForUrgency = (urgency: string) => {
    switch (urgency) {
      case 'Critical':
        return 'border-[#F4C4C7] bg-[#FDF0F1] text-[#A8272E]';
      case 'High':
        return 'border-[#F2D9B3] bg-[#FDF5EA] text-[#8F5212]';
      case 'Medium':
        return 'border-[#E6CED4] bg-[#F3E5E7] text-[#542B3A]';
      default:
        return 'border-[#E9DDE1] bg-[#FAF6F2] text-[#5E4B52]';
    }
  };

  return (
    <div className="bg-white border border-[#E9DDE1] rounded-2xl p-6 shadow-[0_2px_10px_-3px_rgba(84,43,58,0.06)] flex flex-col justify-between h-full">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-semibold text-[#24171C]">Emergency Request Status</h3>
            <p className="text-xs text-[#7B646C] mt-0.5">Fulfillment pipeline &amp; active urgency load</p>
          </div>
          <span className="text-sm font-mono tabular-nums font-semibold text-[#542B3A]">
            {totalRequests} total
          </span>
        </div>

        <div className="h-3 w-full rounded-md overflow-hidden bg-[#F3E5E7] flex mb-4">
          {totalRequests === 0 ? (
            <div className="w-full bg-[#EFE4E7]" />
          ) : (
            statuses.map((s) => (
              <div
                key={s.status}
                style={{ width: `${(s.count / totalRequests) * 100}%` }}
                className={`${colorForStatus(s.status)} transition-all`}
                title={`${s.status}: ${s.count}`}
              />
            ))
          )}
        </div>

        <div className="space-y-2.5">
          {statuses.map((s) => {
            const pct = totalRequests > 0 ? Math.round((s.count / totalRequests) * 100) : 0;
            return (
              <div key={s.status} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-sm ${colorForStatus(s.status)}`} />
                  <span className="text-[#453239]">{s.status}</span>
                </div>
                <div className="font-mono tabular-nums text-xs text-[#7B646C]">
                  <span className="font-semibold text-[#24171C]">{s.count}</span>
                  <span className="text-[#9E8790] ml-1.5">({pct}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-[#F3E5E7]">
        <div className="text-xs font-medium text-[#7B646C] mb-2.5">Open Requests by Urgency</div>
        {urgencies.length === 0 ? (
          <p className="text-xs text-[#9E8790]">No open requests in queue.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {urgencies.map((u) => (
              <div
                key={u.urgency}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 ${styleForUrgency(u.urgency)}`}
              >
                <span className="text-xs font-semibold">{u.urgency}</span>
                <span className="font-mono tabular-nums text-sm font-bold">{u.count}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
