import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Phone, Eye } from "lucide-react";
import {
  formatCurrency,
  getTemperatureConfig,
  LEAD_STAGES,
  safeFormatDate,
  type DbLead,
} from "@/lib/leadConstants";

interface LeadKanbanBoardProps {
  leads: DbLead[];
  getProfileName: (userId: string | null) => string;
  onOpenLead: (lead: DbLead) => void;
  onStageChange: (leadId: string, stage: string) => Promise<void>;
  onLogCall?: (leadId: string, phone: string) => void;
}

const COLUMN_CARD_LIMIT = 20;

export function LeadKanbanBoard({
  leads,
  getProfileName,
  onOpenLead,
  onStageChange,
  onLogCall,
}: LeadKanbanBoardProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>({});

  const columns = useMemo(() => {
    const map = new Map<string, DbLead[]>();
    for (const s of LEAD_STAGES) map.set(s.value, []);
    for (const lead of leads) {
      const key = LEAD_STAGES.some((s) => s.value === lead.stage) ? lead.stage! : "new";
      map.get(key)!.push(lead);
    }
    return LEAD_STAGES.map((stage) => {
      const items = map.get(stage.value) ?? [];
      const totalValue = items.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
      return { stage, items, totalValue };
    });
  }, [leads]);

  const handleDrop = async (targetStage: string) => {
    setDropTarget(null);
    if (!draggingId) return;
    const dragged = leads.find((l) => l.id === draggingId);
    setDraggingId(null);
    if (!dragged || dragged.stage === targetStage) return;
    await onStageChange(dragged.id, targetStage);
  };

  return (
    <div className="flex gap-3 overflow-x-auto pb-4" aria-label="Lead Kanban Pipeline">
      {columns.map(({ stage, items, totalValue }) => {
        const showAll = !!expandedCols[stage.value];
        const visible = showAll ? items : items.slice(0, COLUMN_CARD_LIMIT);
        const isOver = dropTarget === stage.value;
        return (
          <Card
            key={stage.value}
            className={`min-w-[270px] w-[270px] shrink-0 flex flex-col bg-muted/20 transition-colors ${
              isOver ? "ring-2 ring-primary bg-primary/5" : ""
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDropTarget(stage.value);
            }}
            onDragLeave={() => setDropTarget((curr) => (curr === stage.value ? null : curr))}
            onDrop={(e) => {
              e.preventDefault();
              void handleDrop(stage.value);
            }}
          >
            <CardHeader className="p-3 pb-2 border-b bg-card rounded-t-lg">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
                  <span>{stage.icon}</span>
                  <span>{stage.label}</span>
                </CardTitle>
                <Badge variant="secondary" className="text-[11px] tabular-nums">
                  {items.length}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {formatCurrency(totalValue)} pipeline
              </p>
            </CardHeader>
            <CardContent className="p-2 space-y-2 max-h-[65vh] overflow-y-auto">
              {visible.length === 0 ? (
                <p className="text-[11px] text-muted-foreground text-center py-6">
                  Drop leads here
                </p>
              ) : (
                visible.map((lead) => {
                  const tempCfg = getTemperatureConfig(lead.temperature);
                  return (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={() => setDraggingId(lead.id)}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDropTarget(null);
                      }}
                      className="rounded-md border bg-card p-2.5 shadow-sm hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead)}
                          className="text-left min-w-0 flex-1"
                        >
                          <p className="text-xs font-semibold truncate hover:underline">{lead.name}</p>
                          {lead.address && (
                            <p className="text-[11px] text-muted-foreground truncate" title={lead.address}>{lead.address}</p>
                          )}
                          {lead.company && (
                            <p className="text-[11px] text-muted-foreground truncate">{lead.company}</p>
                          )}
                        </button>
                        {tempCfg && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0"
                            style={{ color: tempCfg.color, background: tempCfg.bg }}
                          >
                            {tempCfg.label}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="truncate">{getProfileName(lead.assigned_to)}</span>
                        <span className="tabular-nums shrink-0">
                          {lead.value ? formatCurrency(lead.value) : safeFormatDate(lead.created_at, "dd MMM")}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1 border-t">
                        <Select
                          value={lead.stage || "new"}
                          onValueChange={(nextStage) => {
                            if (nextStage !== lead.stage) {
                              void onStageChange(lead.id, nextStage);
                            }
                          }}
                        >
                          <SelectTrigger className="h-6 text-[11px] w-[120px] px-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {LEAD_STAGES.map((s) => (
                              <SelectItem key={s.value} value={s.value} className="text-xs">
                                {s.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="flex items-center gap-1">
                          {lead.phone && (
                            <Button size="icon" variant="ghost" className="h-6 w-6" asChild>
                              <a
                                href={`tel:${lead.phone}`}
                                onClick={() => onLogCall?.(lead.id, lead.phone!)}
                                aria-label={`Call ${lead.name}`}
                              >
                                <Phone className="h-3 w-3" />
                              </a>
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            onClick={() => onOpenLead(lead)}
                            aria-label={`Open ${lead.name}`}
                          >
                            <Eye className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              {items.length > COLUMN_CARD_LIMIT && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full h-7 text-xs"
                  onClick={() =>
                    setExpandedCols((prev) => ({ ...prev, [stage.value]: !showAll }))
                  }
                >
                  {showAll ? "Show fewer" : `Show all ${items.length}`}
                </Button>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

