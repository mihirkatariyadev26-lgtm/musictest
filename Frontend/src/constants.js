export const ACCESS_MODES = [
  {
    id: 'host',
    label: 'Host only',
    description: 'Only the host can pick the next track.',
    icon: 'H',
    short: 'Host picks',
  },
  {
    id: 'guests',
    label: 'Guests',
    description: 'Guests pick tracks. The host still drives playback.',
    icon: 'G',
    short: 'Guests pick',
  },
  {
    id: 'mix',
    label: 'Mix',
    description: 'Anyone in the room can pick tracks.',
    icon: 'M',
    short: 'Anyone picks',
  },
]

export const DEMO_SONGS = [
  {
    id: 'jfKfPfyJRdk',
    title: 'lofi hip hop radio — beats to relax/study to',
    channel: 'Lofi Girl',
    duration: 'LIVE',
  },
  {
    id: '5qap5aO4i9A',
    title: 'lofi hip hop radio — beats to sleep/chill to',
    channel: 'Lofi Girl',
    duration: 'LIVE',
  },
  {
    id: 'DWcJFNfaw9c',
    title: 'Jazz in the Background',
    channel: 'Cafe Music BGM channel',
    duration: '3:48',
  },
]

export const ROLE_OPTIONS = [
  { id: 'host', label: 'Host' },
  { id: 'guest', label: 'Guest' },
]
