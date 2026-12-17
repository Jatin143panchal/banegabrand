import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useMyProfile } from "@/hooks/useMyProfile";
import {
  buildWhatsAppUrl,
  DEFAULT_WHATSAPP_TEMPLATES,
  fillWhatsAppTemplate,
  type WhatsAppTemplate,
} from "@/lib/whatsappTemplates";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MessageCircle, ExternalLink } from "lucide-react";

interface WhatsAppTemplateMenuProps {
  phone: string | null | undefined;
  leadName: string;
  company?: string | null;
  leadType?: string | null;
  size?: "sm" | "icon";
  onSend?: (templateName: string) => void;
}

export function WhatsAppTemplateMenu({
  phone,
  leadName,
  company,
  leadType,
  size = "sm",
  onSend,
}: WhatsAppTemplateMenuProps) {
  if (!phone) return null;


  const openChat = (templateName: string, message?: string) => {
    const url = buildWhatsAppUrl(phone, message);
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
    onSend?.(templateName);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {size === "icon" ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-emerald-600 hover:text-emerald-700"
            title="WhatsApp templates"
            aria-label={`WhatsApp ${leadName}`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="text-emerald-700 border-emerald-200 hover:bg-emerald-50">
            <MessageCircle className="mr-1 h-3.5 w-3.5" />
            WhatsApp
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs">Send WhatsApp Template</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <TemplateItems leadName={leadName} company={company} leadType={leadType} openChat={openChat} />
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => openChat("Blank Chat")} className="cursor-pointer text-xs">
          <ExternalLink className="mr-2 h-3.5 w-3.5" />
          Open blank WhatsApp chat
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}


function TemplateItems({ leadName, company, leadType, openChat }: Pick<WhatsAppTemplateMenuProps, "leadName" | "company" | "leadType"> & {
  openChat: (name: string, message: string) => void;
}) {
  const { user } = useAuth();
  const profile = useMyProfile();

  const { data: customTemplates = [] } = useQuery({
    queryKey: ["templates", "whatsapp"],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("templates")
        .select("id,name,body")
        .eq("type", "whatsapp")
        .eq("is_active", true)
        .order("name");
      if (error) return [] as WhatsAppTemplate[];
      return (data ?? [])
        .filter((t) => !!t.body)
        .map((t) => ({ id: t.id, name: t.name, body: t.body || "" }));
    },
  });

  const templates = useMemo(
    () => (customTemplates.length > 0 ? [...customTemplates, ...DEFAULT_WHATSAPP_TEMPLATES] : DEFAULT_WHATSAPP_TEMPLATES),
    [customTemplates],
  );

  const senderName = profile.data?.display_name || "BanegaBrand Team";
  return (
    <>
      {templates.map((tpl) => {
        const filled = fillWhatsAppTemplate(tpl.body, {
          name: leadName,
          company,
          sender: senderName,
          lead_type: leadType,
        });
        return (
          <DropdownMenuItem
            key={tpl.id}
            onClick={() => openChat(tpl.name, filled)}
            className="flex flex-col items-start gap-0.5 py-2 cursor-pointer"
          >
            <span className="font-medium text-xs">{tpl.name}</span>
            <span className="text-[11px] text-muted-foreground line-clamp-2">{filled}</span>
          </DropdownMenuItem>
        );
      })}
    </>
  );
}
