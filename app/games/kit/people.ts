import { useEffect, useState } from 'react';
import { Person } from '../../../lib/games/types';
import { api } from '../guess-who/api';

/** Everyone in the family photo pool, or null while loading. Draw them with <Face person={...} />. */
export function usePeople() {
  const [people, setPeople] = useState<Person[] | null>(null);
  useEffect(() => {
    api('/people').then((result) => setPeople(result.people), () => setPeople([]));
  }, []);
  return people;
}
