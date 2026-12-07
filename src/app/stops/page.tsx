import { StopsList } from "./stops-list";

export const metadata = { title: "CHS Driver – Deliveries" };

// Static shell; the list itself comes from the phone's saved copy (works without signal)
// and is refreshed from /api/driver/invoices.
export default function StopsPage() {
  return <StopsList />;
}
