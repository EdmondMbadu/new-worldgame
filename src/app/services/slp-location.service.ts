import { Injectable } from '@angular/core';
import { Solution } from '../models/solution';
import { SlpLocationContext } from './slp-launch-resource.service';
import { SlpPlaceService } from './slp-place.service';

type LocatedSolution = Solution & { recruitmentProfile?: { location?: string } & Solution['recruitmentProfile'] } & Partial<Record<
  'location' | 'targetLocation' | 'launchLocation' | 'place' | 'city' | 'locationCity' |
  'region' | 'state' | 'stateProvince' | 'locationRegion' | 'country' | 'locationCountry', string>>;

@Injectable({ providedIn: 'root' })
export class SlpLocationService {
  constructor(private places: SlpPlaceService) {}

  private key(id: string, uid: string) {
    return 'slp_publish_location:' + encodeURIComponent(id) + ':' + encodeURIComponent(uid);
  }

  resolve(id: string, uid: string, solution?: LocatedSolution, profile?: string): SlpLocationContext {
    try {
      const raw = localStorage.getItem(this.key(id, uid)) || localStorage.getItem('slp_publish_location:' + id)
        || localStorage.getItem('slp_publish_location');
      const saved = raw && JSON.parse(raw);
      if (saved?.mode === 'global') return {mode: 'global'};
      if (saved?.city && saved.country) return this.local(saved.city, saved.region, saved.country);
    } catch { /* A location can still be selected for this session. */ }

    const place = solution?.location || solution?.targetLocation || solution?.launchLocation || solution?.place || solution?.recruitmentProfile?.location;
    const parsed = typeof place === 'string' && this.places.parse(place);
    if (parsed && parsed.country) return this.local(parsed.city, parsed.region, parsed.country);
    const city = solution?.city || solution?.locationCity;
    const country = solution?.country || solution?.locationCountry;
    if (city && country) return this.local(city, solution?.region || solution?.state || solution?.stateProvince || solution?.locationRegion, country);
    const home = typeof profile === 'string' && this.places.parse(profile);
    return home && home.country ? this.local(home.city, home.region, home.country) : {mode: 'global'};
  }

  private local(city: string, region: string | undefined, country: string): SlpLocationContext {
    const place = this.places.normalizeLocationParts(city, region || '', country);
    return { mode: 'location', city: place.city, region: place.region, country: place.country };
  }

  save(id: string, uid: string, location: SlpLocationContext) {
    localStorage.setItem(this.key(id, uid), JSON.stringify(location));
  }
}
