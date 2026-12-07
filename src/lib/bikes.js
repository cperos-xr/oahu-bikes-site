// Simple in-memory mock of bikes inventory.
// In production, replace with a DB or API call.

const BIKES = [
  // No hotel partners yet (2026-12-07): set hotelSlug once a hotel keeps bikes on site.
  { id: "1", status: "available", hotelSlug: null, model: "RadExpand 5", locationName: "McCully Recreation Center" },
  { id: "2", status: "rented", hotelSlug: null, model: "RadExpand 5", locationName: "McCully Recreation Center" },
  { id: "3", status: "available", hotelSlug: null, model: "RadExpand 5", locationName: "Magic Island" },
  { id: "4", status: "rented", hotelSlug: null, model: "RadExpand 5", locationName: "Hau Tree / Kaimana Beach" },
  { id: "5", status: "available", hotelSlug: null, model: "RadExpand 5", locationName: "San Souci" },
  { id: "6", status: "rented", hotelSlug: null, model: "RadExpand 5", locationName: "Magic Island" },
];

export function getBikeById(id) {
  return BIKES.find((b) => b.id === String(id));
}

export function isBikeAvailable(id) {
  const b = getBikeById(id);
  return !!b && b.status === "available";
}

export function listBikes() {
  return BIKES.slice();
}
