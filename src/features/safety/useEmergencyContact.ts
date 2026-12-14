import { useEffect, useState } from 'react';
import { db } from '../../db/database';
import { extractPhoneNumber } from '../../utils/geo';

export interface EmergencyContact {
  name: string;
  phone: string;
}

/**
 * Phone number of the emergency contact from the running "I'm back" timer, if it is a phone
 * number (Telegram handles are ignored). Used to address SOS and check-in SMS.
 */
export function useEmergencyContact(): EmergencyContact | null {
  const [contact, setContact] = useState<EmergencyContact | null>(null);
  useEffect(() => {
    let cancelled = false;
    db.safetyTimers
      .toArray()
      .then((all) => {
        const running = all
          .filter((x) => x.status === 'active' || x.status === 'overdue')
          .sort((a, b) => b.createdAt - a.createdAt)[0];
        const phone = extractPhoneNumber(running?.contactPhoneOrTg);
        if (!cancelled && running && phone) setContact({ name: running.contactName.trim(), phone });
      })
      .catch(() => {
        // no saved timer: the user picks the recipient in the SMS app
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return contact;
}
