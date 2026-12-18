import { apiRequest } from '../../../shared/api/client';

export function getFavorites() {
  return apiRequest('/api/favorites');
}

export function toggleFavoriteApi(item) {
  return apiRequest('/api/favorites/toggle', {
    method: 'POST',
    body: JSON.stringify(item),
  });
}
