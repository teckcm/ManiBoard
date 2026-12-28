// Radio stations, in the order they appear on the Radio page. Add or remove lines freely.
//   lang: 'Hindi', 'Hindi devotional' or 'Sindhi' (the section it shows under)
//   url:  a direct MP3 or AAC stream. It must start with https:// (the page is https, so browsers block
//         http streams), and it can't be an .m3u8 link (the player here doesn't read those).
//   ads:  true if the station may carry adverts; its card then says "Ads?".
//   id:   never change it once used: favourites are saved by id.
// All of them were checked on 2026-12-27: each played, and most named the song that was on.
window.MANIBOARD_STATIONS = [
  { id: 'hi-now', lang: 'Hindi', name: 'Bollywood Now', note: 'New film songs', url: 'https://drive.uber.radio/uber/bollywoodnow/icecast.audio' },
  { id: 'hi-love', lang: 'Hindi', name: 'Bollywood Love', note: 'Romantic songs', url: 'https://drive.uber.radio/uber/bollywoodlove/icecast.audio' },
  { id: 'hi-2010s', lang: 'Hindi', name: 'Bollywood 2010s', note: 'Hits of the 2010s', url: 'https://drive.uber.radio/uber/bollywood2010s/icecast.audio' },
  { id: 'hi-2000s', lang: 'Hindi', name: 'Bollywood 2000s', note: 'Hits of the 2000s', url: 'https://drive.uber.radio/uber/bollywood2000s/icecast.audio' },
  { id: 'hi-90s', lang: 'Hindi', name: 'Bollywood 90s', note: 'DesiZone Radio', url: 'https://www.desizoneradio.com/relay3' },
  { id: 'hi-dance', lang: 'Hindi', name: 'Bollywood Dance', note: 'Party songs', url: 'https://drive.uber.radio/uber/bollywooddance/icecast.audio' },
  { id: 'hi-srk', lang: 'Hindi', name: 'Shah Rukh Khan', note: 'Songs from his films', url: 'https://drive.uber.radio/uber/bollywoodshahrukhkhan/icecast.audio' },
  { id: 'hi-alka', lang: 'Hindi', name: 'Alka Yagnik', note: 'Singer', url: 'https://drive.uber.radio/uber/bollywoodalkayagnik/icecast.audio' },
  { id: 'hi-shreya', lang: 'Hindi', name: 'Shreya Ghoshal', note: 'Singer', url: 'https://drive.uber.radio/uber/bollywoodshreyaghosal/icecast.audio' },
  // Hosted by Zeno, which can put adverts into its streams.
  { id: 'hi-retro', lang: 'Hindi', name: 'Radio Retro Bollywood', note: 'Old songs', ads: true, url: 'https://stream.zeno.fm/v2zfmxef798uv' },
  { id: 'hi-kishore', lang: 'Hindi', name: 'Kishore Kumar', note: 'Old songs', ads: true, url: 'https://stream.zeno.fm/0ghtfp8ztm0uv' },
  { id: 'hi-lata', lang: 'Hindi', name: 'Lata Mangeshkar', note: 'Old songs', ads: true, url: 'https://stream.zeno.fm/g95zm67prfhvv' },
  { id: 'hi-rafi', lang: 'Hindi', name: 'Mohammed Rafi', note: 'Old songs', ads: true, url: 'https://stream.zeno.fm/0zkr7x8ztm0uv' },
  // Mirchi's own streams for the USA. Its Indian FM stations have no https MP3/AAC stream that we found, and Radio City has none either.
  { id: 'hi-mirchi-nj', lang: 'Hindi', name: 'Radio Mirchi NJ', note: 'New Jersey', ads: true, url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/NJS_HIN_ESTAAC.aac' },
  { id: 'hi-mirchi-sf', lang: 'Hindi', name: 'Radio Mirchi SF', note: 'San Francisco', ads: true, url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/SFO_HIN_PSTAAC.aac' },
  // From TuneIn's Bollywood list. They play straight from each station, because TuneIn's own player is a
  // web page inside the page, which the remote can't work.
  { id: 'hi-lycagold', lang: 'Hindi', name: 'Lyca Gold', note: 'On TuneIn', ads: true, url: 'https://listen-lycaradio.sharp-stream.com/1035.mp3' },
  { id: 'hi-lyca', lang: 'Hindi', name: 'Lyca Radio', note: 'On TuneIn', ads: true, url: 'https://listen-lycaradio.sharp-stream.com/1458.mp3' },
  { id: 'hi-namkin', lang: 'Hindi', name: 'Radio Namkin', note: 'On TuneIn', ads: true, url: 'https://stream.zeno.fm/yg1qhsbaqv5tv' },
  { id: 'hi-hits', lang: 'Hindi', name: 'Hits of Bollywood', note: 'On TuneIn', ads: true, url: 'https://stream.zeno.fm/8ty8szwpwfeuv' },

  // The Bhakti World stream names (hot, dard, ibadat…) are odd but right: each named matching bhajans when checked.
  { id: 'hd-bhakti', lang: 'Hindi devotional', name: 'Bhakti Sangeet', note: 'Bhajans', ads: true, url: 'https://stream.zeno.fm/epylmeu4zf7vv' },
  { id: 'hd-ganesh', lang: 'Hindi devotional', name: 'Ganesh Ji', note: 'Bhakti World', url: 'https://radio2bindia.out.airtime.pro/radio2bindia_a' },
  { id: 'hd-shiva', lang: 'Hindi devotional', name: 'Shiv Ji', note: 'Bhakti World', url: 'https://hot.out.airtime.pro/hot_a' },
  { id: 'hd-ram', lang: 'Hindi devotional', name: 'Shri Ram', note: 'Bhakti World', url: 'https://dard.out.airtime.pro/dard_a' },
  { id: 'hd-krishna', lang: 'Hindi devotional', name: 'Krishna', note: 'Bhakti World', url: 'https://millenniumhits.out.airtime.pro/millenniumhits_a' },
  { id: 'hd-hanuman', lang: 'Hindi devotional', name: 'Hanuman Ji', note: 'Bhakti World', url: 'https://2bhanuman.out.airtime.pro/2bhanuman_a' },
  { id: 'hd-devi', lang: 'Hindi devotional', name: 'Devi Maa', note: 'Bhakti World', url: 'https://ibadat.out.airtime.pro/ibadat_a' },
  { id: 'hd-sai', lang: 'Hindi devotional', name: 'Sai Baba', note: 'Bhakti World', url: 'https://iskon2b.out.airtime.pro/iskon2b_a' },
  { id: 'hd-mantra', lang: 'Hindi devotional', name: 'Mantra Shakti', note: 'Bhakti World', url: 'https://djbeat.out.airtime.pro/djbeat_a' },
  { id: 'hd-mahakatha', lang: 'Hindi devotional', name: 'Mahakatha Radio', note: 'Sanskrit mantras', url: 'https://mahakatharadio.com/api/station/live.mp3' },
  { id: 'hd-kripalu', lang: 'Hindi devotional', name: 'Kripalu Bhakti Dhara', note: 'Kirtan and talks', url: 'https://kbd.out.airtime.pro/kbd_b' },
  { id: 'hd-iskcon', lang: 'Hindi devotional', name: 'Hare Krishna Kirtan', note: 'Mantra Radio', url: 'https://whsh4u-panel.com/proxy/gsedemag?mp=/stream' },
  { id: 'hd-radhasoami', lang: 'Hindi devotional', name: 'Radhasoami', note: 'Rakshak Jeev Ke', ads: true, url: 'https://stream.zeno.fm/bffppg1gwa0uv' },
  { id: 'hd-mata', lang: 'Hindi devotional', name: 'Bhakti Sagar', note: 'Mata bhajans', ads: true, url: 'https://stream.zeno.fm/syu0rdutvxhvv' },
  { id: 'hd-bhakti2', lang: 'Hindi devotional', name: 'Bhakti Sangeet 2', note: 'Bhajans', ads: true, url: 'https://stream.zeno.fm/ut3kgm1vsa0uv' },
  { id: 'hd-goldy', lang: 'Hindi devotional', name: 'Goldy Aaradhna', note: 'Bhajans', ads: true, url: 'https://stream.zeno.fm/s14278r2cm8uv' },
  { id: 'hd-gita', lang: 'Hindi devotional', name: 'Bhagavad Gita', note: 'Bhakti World', ads: true, url: 'https://stream.zeno.fm/ijklcild1wrtv' },

  { id: 'si-hd', lang: 'Sindhi', name: 'Radio Sindhi HD', note: 'Sindhi pop', url: 'https://stream.radiosindhi.com/proxy/radiosindhihd/stream' },
  { id: 'si-classic', lang: 'Sindhi', name: 'Radio Sindhi Classic', note: 'Old Sindhi songs', url: 'https://stream.radiosindhi.com/proxy/classic/stream' },
  { id: 'si-prime', lang: 'Sindhi', name: 'Radio Sindhi Prime', note: 'Sindhi pop and interviews', url: 'https://stream.radiosindhi.com/proxy/prime/stream' },
  { id: 'si-vishwas', lang: 'Sindhi', name: 'Radio Sindhi Vishwas', note: 'Devotional', url: 'https://stream.radiosindhi.com/proxy/vishwas/stream' },
  { id: 'si-kanwarram', lang: 'Sindhi', name: 'Bhagat Kanwarram', note: 'Radio Sindhi', url: 'https://stream.radiosindhi.com/proxy/bhagatkanwarram/stream' },
  { id: 'si-dadashyam', lang: 'Sindhi', name: 'Dada Shyam', note: 'Radio Sindhi', url: 'https://stream.radiosindhi.com/proxy/dadashyam/stream' },
  { id: 'si-satnam', lang: 'Sindhi', name: 'Satnam Sakhi', note: 'Radio Sindhi', url: 'https://stream.radiosindhi.com/proxy/satnamsakhi/stream' },
  { id: 'si-voice', lang: 'Sindhi', name: 'Radio Voice of Sindh', note: 'From London', url: 'https://a12.asurahosting.com/listen/radio_voice_of_sindh_london/radio.mp3' }
];
