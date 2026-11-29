export default {
  id: 'collaboration',
  title: 'Shape a Lantern Valley cut',
  outputFile: 'collaboration.mp4',
  fps: 24,
  duration: 20,
  canvas: {width: 1600, height: 900},
  workspace: {
    id: 'lantern-valley-session',
    projectName: 'Lantern Valley',
    timelineId: 'tour-cut',
    timelineName: 'Tour cut',
    seed: {
      config: {
        output: {resolution: '1280x720', fps: 24, file: 'lantern-valley.mp4'},
        tracks: [{id: 'film', kind: 'visual', label: 'Film', scale: 1, fit: 'contain', opacity: 1, blendMode: 'normal'}],
        clips: [
          {id: 'opening', track: 'film', clipType: 'media', label: 'Valley flight', at: 0, from: 0, to: 4, asset: 'flight'},
          {id: 'guide', track: 'film', clipType: 'media', label: 'Valley guide', at: 4, from: 3, to: 5, asset: 'guide-view'},
          {id: 'closing', track: 'film', clipType: 'media', label: 'Return flight', at: 6, from: 8, to: 11, asset: 'flight'},
        ],
      },
      registry: {assets: {
        flight: {file: '/astrid/onboarding/lantern-valley-14s-v1/64b582473e2a003b3f12a73fcdee4df9b7e5481e8c139ff5a86f158a041b1851.mp4', filename: 'Lantern Valley flight.mp4', type: 'video/mp4', duration: 14, resolution: '1344x768'},
        'guide-view': {file: '/astrid/onboarding/lantern-valley-14s-v1/f6829f7778fb9fdcda9159635a0444b81a6769e9518d326607fbd403e77c0ed2.mp4', filename: 'Lantern Valley guide.mp4', type: 'video/mp4', duration: 14, resolution: '1280x720'},
      }},
    },
  },
  panels: {inspector: 'host:properties'},
  poses: [
    {name: 'The edit', at: 0, layout: 'dock', panel: 'inspector', lanes: []},
    {name: 'Conversation', at: 2.2, layout: 'dock', panel: 'inspector', lanes: [], transition: {duration: 0.8}},
    {name: 'Timeline changes', at: 8.1, layout: 'dock', panel: 'inspector', lanes: [], transition: {duration: 0.8}},
    {name: 'Closing shot', at: 10.5, layout: 'dock', panel: 'inspector', lanes: [], transition: {duration: 0.8}},
    {name: 'Replacement', at: 12.9, layout: 'dock', panel: 'inspector', lanes: [], transition: {duration: 0.8}},
    {name: 'Playback', at: 14, layout: 'dock', panel: 'inspector', lanes: [], transition: {duration: 0.8}},
  ],
  chat: {
    seed: 1107,
    messages: [
      {id: 'request', role: 'user', at: 0.1, duration: 0.5, text: 'Add the Lantern Valley guide and a closing shot after the flight, then tighten the opening join. Also find a higher-resolution flight.'},
      {id: 'reply', role: 'assistant', at: 4, duration: 3.2, text: 'The guide and closing shot are on the Film track. The higher-resolution lookup failed. Next I’ll shorten the opening, move both later clips up to keep the cut joined, and replace the closing flight with the guide view.'},
    ],
    actions: [
      {id: 'add-guide', name: 'Add guide and closing shots', start: 0.65, end: 3.9, status: 'done', result: 'Added the guide and closing shots to the timeline.'},
      {id: 'resolve-source', name: 'Find a higher-resolution flight', start: 1, end: 2.6, status: 'failed', result: 'No higher-resolution flight is available in this tour.'},
    ],
  },
  timeline: {
    buildUp: {initial: ['opening'], order: ['guide', 'closing']},
    revisions: [
      {at: 8, duration: 2.1, clips: [
        {id: 'opening', duration: 3},
        {id: 'guide', at: 3},
        {id: 'closing', at: 5},
      ]},
      {at: 11, duration: 1.5, clips: [
        {id: 'closing', asset: 'guide-view'},
      ]},
    ],
  },
  playback: [
    {at: 10.2, action: 'seek', to: 6.5},
    {at: 12.6, action: 'seek', to: 6.5},
    {at: 14, action: 'seek', to: 0},
    {at: 14.2, action: 'play'},
    {at: 19.6, action: 'pause'},
  ],
};
