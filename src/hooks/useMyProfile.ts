import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

type ProfileSummary = { display_name: string | null; avatar_url: string | null };

export function useMyProfile() {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ["my-profile", user?.id];
  const query = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from("profiles").select("display_name,avatar_url")
        .eq("user_id", user!.id).abortSignal(signal).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const update = (changes: Partial<ProfileSummary>) => client.setQueryData<ProfileSummary>(key, previous => ({
    display_name: null, avatar_url: null, ...previous, ...changes,
  }));
  return { ...query, update };
}
