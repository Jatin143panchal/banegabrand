import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { employeeDepartments } from "@/lib/roles";
import { parseDepartments } from "@/lib/adminDashboard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface DepartmentMultiSelectProps {
  value: string;
  onChange: (nextValue: string) => void;
  excludeDepartments?: readonly string[];
}

export function DepartmentMultiSelect({
  value,
  onChange,
  excludeDepartments = [],
}: DepartmentMultiSelectProps) {
  const [customDept, setCustomDept] = useState("");
  const selected = parseDepartments(value);
  const selectedSet = new Set(selected.map((d) => d.toLowerCase()));
  const excludedSet = new Set(excludeDepartments.map((d) => d.toLowerCase()));

  const options = [
    ...employeeDepartments.filter((d) => !excludedSet.has(d.toLowerCase())),
    ...selected.filter(
      (d) =>
        !employeeDepartments.some((known) => known.toLowerCase() === d.toLowerCase()) &&
        !excludedSet.has(d.toLowerCase()),
    ),
  ];

  const toggle = (dept: string) => {
    const exists = selectedSet.has(dept.toLowerCase());
    const next = exists
      ? selected.filter((item) => item.toLowerCase() !== dept.toLowerCase())
      : [...selected, dept];
    onChange(next.join(", "));
  };

  const addCustom = () => {
    const trimmed = customDept.trim().replace(/[,;]+/g, "");
    if (!trimmed) return;
    if (!selectedSet.has(trimmed.toLowerCase())) {
      onChange([...selected, trimmed].join(", "));
    }
    setCustomDept("");
  };

  return (
    <div className="space-y-2 pt-1">
      <div className="flex flex-wrap gap-1.5">
        {options.map((dept) => {
          const active = selectedSet.has(dept.toLowerCase());
          return (
            <button
              key={dept}
              type="button"
              onClick={() => toggle(dept)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              {active && <Check className="h-3 w-3" />}
              <span>{dept}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <Input
          value={customDept}
          onChange={(e) => setCustomDept(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="Add custom / manual department..."
          className="h-8 text-xs"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 px-2.5 text-xs shrink-0"
          onClick={addCustom}
          disabled={!customDept.trim()}
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          Add
        </Button>
      </div>
    </div>
  );
}

