import { useQuery } from "@tanstack/react-query";
import { BRANDING_QUERY_KEY, DEFAULT_BRANDING, fetchBranding } from "@/lib/branding";

export function useBranding() {
  return useQuery({
    queryKey: BRANDING_QUERY_KEY,
    queryFn: fetchBranding,
    placeholderData: DEFAULT_BRANDING,
    staleTime: 30_000,
  });
}
