export const formatSeniorDate = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export const formatSeniorTime = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
};

export const formatRelativeTime = (timestamp) => {
  if (!timestamp) return 'Just now';
  const now = Date.now();
  const past = timestamp instanceof Date ? timestamp.getTime() : new Date(timestamp).getTime();
  const diffMinutes = Math.floor((now - past) / (1000 * 60));

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes === 1) return '1 minute ago';
  if (diffMinutes < 60) return `${diffMinutes} minutes ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} days ago`;
};

export const formatEmergencyPhone = (phoneNumber) => {
  if (!phoneNumber) return '';
  const cleaned = ('' + phoneNumber).replace(/\D/g, '');
  const match = cleaned.match(/^(\d{3})(\d{3})(\d{4})$/);
  if (match) {
    return `(${match[1]}) ${match[2]}-${match[3]}`;
  }
  return phoneNumber;
};

/**
 * Return a 1-line time-of-day greeting in IST (Asia/Kolkata),
 * optionally suffixed with the senior's name.
 */
export const getIstGreeting = (date = new Date(), seniorName = '') => {
  const d = date instanceof Date ? date : new Date(date);
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: false,
  }).format(d);
  const hour = Number.parseInt(hourStr, 10) % 24;

  let salutation = 'Good evening';
  if (hour >= 5 && hour < 12) {
    salutation = 'Good morning';
  } else if (hour >= 12 && hour < 17) {
    salutation = 'Good afternoon';
  } else if (hour >= 17 && hour < 21) {
    salutation = 'Good evening';
  } else {
    salutation = 'Good night';
  }

  const trimmedName = typeof seniorName === 'string' ? seniorName.trim() : '';
  return trimmedName ? `${salutation}, ${trimmedName}` : salutation;
};

