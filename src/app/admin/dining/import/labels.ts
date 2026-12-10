export const FLAG_LABEL: Record<string, string> = {
  not_restaurant: "May not be a restaurant", near_county_line: "Near the county line", no_coordinates: "No map location", outside_county: "Outside the county",
  no_hours: "No hours", no_phone: "No phone", chain: "Chain", permanently_closed: "Permanently closed", temporarily_closed: "Temporarily closed",
  conflicts: "Conflicts with listing", new_in_refresh: "New in refresh",
};
export const MATCH_LABEL: Record<string, string> = { new: "New restaurant", match: "Matches a listing", possible_match: "Possible match" };
export const money = (c: number | null | undefined) => (c == null ? "—" : `$${(c / 100).toFixed(2)}`);

