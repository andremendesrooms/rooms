import type { PropertyWithPhotos } from "./types";

export function groupSharedRooms(properties: PropertyWithPhotos[], count: 2 | 3) {
  const homes = new Map<string, Map<string, PropertyWithPhotos>>();

  for (const property of properties) {
    if (!property.shared_home_key || !property.available_from || property.status !== "available" || !property.photos.length) continue;
    const rooms = homes.get(property.shared_home_key) ?? new Map();
    rooms.set(property.id, property);
    homes.set(property.shared_home_key, rooms);
  }

  return Array.from(homes.values()).flatMap(home => {
    if (home.size < count) return [];
    const rooms = [...home.values()].slice(0, count);
    const availableFrom = rooms.map(room => room.available_from!).reduce((latest, date) => date > latest ? date : latest);
    return [{ rooms, availableFrom }];
  });
}
