/**
 * The curated starter pack shown in Discover. Avatar and banner URLs were
 * resolved from YouTube's public channel pages; titles, handles and subscriber
 * counts are baked in so the first visit needs no network at all. Everything is
 * a normal channel id — following works exactly like following a searched one.
 */
import type { StarterChannel } from './youtube'

export const STARTER_CHANNELS: readonly StarterChannel[] = [
  {
    channelId: 'UC5NOEUbkLheQcaaRldYW5GA',
    title: 'tagesschau',
    handle: '/@tagesschau',
    avatarUrl:
      'https://yt3.googleusercontent.com/9EmplOcwPUsr4FnvxJx_vQe8octHR-lmvdMBu5KEo1PfFWZQWV1QPg30v4YX4OQiA0matxfrCn0=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/QfVX9e-lZbPHPukjIcOyL83pOPklYehlp4SiwUm8rK9tUs9VsHMh2Tmqx2Nks4vQgfnCCdCoaKc=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'Germany’s flagship public news bulletin: politics, world affairs and daily headlines.',
    subscriberText: '2,27 Mio. Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCeqKIgPQfNInOswGRWt48kQ',
    title: 'ZDFheute Nachrichten',
    handle: '/@ZDFheute',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_kdfkzxAw6EEII0JcY7HsYyZMwAGe1ycdDDrHwAxRky5Xg=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/985bZQH0y-FyDu39jXuS_nrVpD1lyzDritjNd013xlERJgu6f70IlwRr_RvAXwhcpWPtnoF9lxs=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Breaking news, explainers and live coverage from Germany’s ZDF newsroom.',
    subscriberText: '1,89 Mio. Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCMIgOXM2JEQ2Pv2d0_PVfcg',
    title: 'DW Deutsch',
    handle: '/@dwdeutsch',
    avatarUrl:
      'https://yt3.googleusercontent.com/xSfyRmiSygZffoQqSS7K1W0OgUyTcZ49AqLSAugOO5UbCUdIQiHLmeJogM7fYTv-1g48lU7Hyw=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/ukEgRU0gPj0WXJm0wMgGctZX7tJMvM-4hc5hcXNX2gQvJBMRootYDZHUpSmYe-m4muE-ppXZ2JU=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Deutsche Welle’s German-language news, analysis and documentaries from Berlin.',
    subscriberText: '1,15 Mio. Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCZMsvbAhhRblVGXmEXW8TSA',
    title: 'WELT Nachrichtensender',
    handle: '/@WELTVideoTV',
    avatarUrl:
      'https://yt3.googleusercontent.com/1fobJYcLZazCjd0_98zEAqcwspK9jCK7UHpmaZgrKp83mx1rWS_dUFX8PU2gbu4eO4jhP7leUg=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/srtnj7aoaRmqukM2EHyBfI6fbKBxKMAU6vD9D3-Dg87RmcXgvf-f3qG_SSsTEGRO5TRi0o2KmY4=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Live news, interviews and political debate from WELT.',
    subscriberText: '2,49 Mio. Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCSeil5V81-mEGB1-VNR7YEA',
    title: 'ntv Nachrichten',
    handle: '/@n-tv',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_kNKDo4TD5B1FJzJ-1UZenDHwr89uFXmMKIgYb7JbkYm44=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/OFzFUNZbg7guOJNPWFfiRk7tv8WLkxWJFi84sbhZ4U4bNBod9pJ236BODeSWvpiaTKuKUZjV1wg=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Fast German news, business updates and live reports from n-tv.',
    subscriberText: '433.000 Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UC6bx8B0W0x_5NQFAF3Nbd-A',
    title: 'Süddeutsche Zeitung',
    handle: '/@sueddeutsche',
    avatarUrl:
      'https://yt3.googleusercontent.com/NhVtz5hc5Q9SghBZegRt-QlewPc3ueOTQ5Lc4qjc_D-kbAxbPYUhnmgnhkkQIUI906gLNi5yHQ=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/TXhmAaO0QoZpGG1_pwYjxwaZZqmjhNTwNSxtCwmf4u_Hxt8OyVI0bB2d3rw6LYfzi9SMMCPMVw=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Investigative reporting, politics and culture from Süddeutsche Zeitung.',
    subscriberText: '29.300 Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCwRH985XgMYXQ6NxXDo8npw',
    title: 'Dinge Erklärt – Kurzgesagt',
    handle: '/@KurzgesagtDE',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_lslzPhC1Mi2zV0rzu-6XhXhGTI2I7XFui1fs3z2TD_ug=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/Afb3ux7BFOVmcV15hS4LniIZ9VrhaB7ksc1x1VUuBDiQAP82nih_LBgvrWKJUxIxk3-ZIBRz=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Beautifully animated answers to big questions in science, space and society.',
    subscriberText: '2,69 Mio. Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UC1Y7onDsPyfP-lu--SXF-ew',
    title: 'Quarks',
    handle: '/@Quarks',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_l4bDvezc36i3vmptDIlmT9_Hc_kYlyVJg3zlJmsjBf1_M=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/vlvGdFn3CUlUIlpVWrTCw8UXSp5DtdqbJ__GXtUs4hkj_sY_ALHyzZc-Vp0iAz5UsE4AsyOGHw=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Science and medicine explained for everyday life by Germany’s Quarks team.',
    subscriberText: '865.000 Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCyHDQ5C6z1NDmJ4g6SerW8g',
    title: 'MAITHINK X',
    handle: '/@maithinkx',
    avatarUrl:
      'https://yt3.googleusercontent.com/dPNzbGj-vTQ0GFNk6hp16CQUq8i_3rUu1oQ_HucoJjTKGHwEL-6dX4IeofSXVvvkXgvUQKHeb5k=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/cwMSM2-EFPrnP0pvedA2hKExUOnYW8EhXmDnDrpN6OBsxdaBOcSGKC23zbSerJHnXR2jBX8MrA=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Mai Thi Nguyen-Kim tests claims, myths and science with wit and rigor.',
    subscriberText: '1,53 Mio. Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UC5E9-r42JlymhLPnDv2wHuA',
    title: 'Terra X Lesch & Co',
    handle: '/@TerraXLeschundCo',
    avatarUrl:
      'https://yt3.googleusercontent.com/QB0JXWXAFRwlGt1CUYBmZxEmJzEHvvLm9JbeguHcZUwpXG0TrzJhbbaFtgP7iYVXXSFgW5UGIQ=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/X71fgfpgc8vpzuFqXuCbbm_-KSUjH0rpNpVZuSQxyi4Td46O-oGPIoDdpiDAjn9P1XI7AY-r=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Astrophysicist Harald Lesch explains the universe, climate and physics.',
    subscriberText: '1,27 Mio. Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCesjlAoEgN_Sz_cKTvKEmmw',
    title: 'Doktor Whatson',
    handle: '/@DoktorWhatson',
    avatarUrl:
      'https://yt3.googleusercontent.com/PC0vVboCwXxhmxJozMenAVT8cqV1uv42eVzAc50Aipmjf6S11H_BOMSLtPJ6KGxFbZSK54DQxQ=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/Me-5wJSJkhnkIWryQErkBEy3HilAi7PqDZZtQEmgMaRhSGXNr01fHwm3ZKulbOITLIieD9d1YA=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Curious science stories, experiments and technology explained clearly.',
    subscriberText: '428.000 Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCEJDM_70A2EiRqZ41l6bZlg',
    title: '100SekundenPhysik',
    handle: '/@100SekundenPhysik',
    avatarUrl:
      'https://yt3.googleusercontent.com/-22pEoXqSWx744ZKShipOY6mum_4xhLj5VjlQQrpu2aOj-rjtXTmwXLHA1J208_6PftQfsIXfg=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/bCkveJKyVAbxmrAXaotHydu1xHszsNEm21oJ6s36t15L6oOiN6d-FfqrjWW25RsOdcYDUkIpGA=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Physics in one hundred seconds — compact, visual and surprising.',
    subscriberText: '951.000 Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCA3mpqm67CpJ13YfA8qAnow',
    title: 'Terra X History',
    handle: '/@TerraXHistory',
    avatarUrl:
      'https://yt3.googleusercontent.com/sdKc3nVNnGQZkAeCklwoNrWMqR10EQ2pMc_NnjjHkLzsICl_FindzbCzCx4MXlUoGPhb9K4F5qQ=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/AyFGMIh91ll0WurSv2htTq77_RxAViHxXuRhi8zvX7iaCDmxFDehejkZETgQdgR93QezAnkxkQ=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'History documentaries and deep dives from ZDF’s Terra X.',
    subscriberText: '1,43 Mio. Abonnenten',
    category: 'history',
  },
  {
    channelId: 'UCsVWpmoRsNAWZb59b6Pt9Kg',
    title: 'MrWissen2go Geschichte | Terra X',
    handle: '/@MrWissen2goGeschichte',
    avatarUrl:
      'https://yt3.googleusercontent.com/FJ5ZVGDLX7teEkJhha2MsLRD1FyM1PFeh1BZGkluBiQdiyDRdK0I29x8fvwdvee_nmWuko6F=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/d_ltkgRf4zHwcyw1tp8TqNlTjqckAhALaujAFH2oGtQrSXnblhQENz0Mx9_3-Nk4LGltYGZx8w=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'German and world history explained for curious learners.',
    subscriberText: '1,49 Mio. Abonnenten',
    category: 'history',
  },
  {
    channelId: 'UC7FeuS5wwfSR9IwOPkBV7SQ',
    title: 'ZDFinfo Dokus & Reportagen',
    handle: '/@ZDFDoku',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_nPZhGyR2qcxE745O7Xa0O1jzqTtIxuOyLFQLnZ7R9Dx6c=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/PAV20aBK8iSeVY_X4fZgeWAOENSCIwzg4VhXt1aAMk179VVKmtaQjhTy-ZXQzHRS6MOK0c5l=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Long-form documentaries on history, politics, crime and society.',
    subscriberText: '798.000 Abonnenten',
    category: 'history',
  },
  {
    channelId: 'UCZHpIFMfoJJ_1QxNGLJTzyA',
    title: 'MrWissen2go',
    handle: '/@MrWissen2go',
    avatarUrl:
      'https://yt3.googleusercontent.com/oewTM8SRZMD1xjZLgeBF2dlXVkforqUlFqVyUzmwcu4l2w6q72AL_h6Bo7SpqXBMN7BI8phU=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/wXQJk55fJrMqKIaIh6w1GOgfT5D__7oHhMhyRauCd-6w-Cj8Sa8Qr-5PQbo2WpPyjBS1qPqdbg=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Politics, society and general knowledge explained in clear German.',
    subscriberText: '2,41 Mio. Abonnenten',
    category: 'knowledge',
  },
  {
    channelId: 'UCKGMHVipEvuZudhHD05FOYA',
    title: 'Simplicissimus',
    handle: '/@Simplicissimus',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_k-MkUKEf7dq1c82UHYccfhYee9wv6dtyil_JnMHhBemoQ=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/aQj2ewuCk63Ny26_qb6I9d1m5aeUrWHy_4mDNWOV-qcdoU9tX616mO7ePeq_5X2tlW7x7LIW=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Internet culture, business and modern life, researched and explained.',
    subscriberText: '2,6 Mio. Abonnenten',
    category: 'knowledge',
  },
  {
    channelId: 'UCDW1yldFKWrfjrr78aP5Nkw',
    title: "Leeroy will's wissen!",
    handle: '/@leeroywillswissen',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_nTfp18SHAKhuqAnPnTevtRvQTVl4x2_ukSqzGQXObTdSY=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/nQ8NUKF7X5rVhpe1YT2WiFXNFtFn6-nre6XBNvJqleYKycvFDuT2yonKe5frrOxffFmMzBYa=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Leeroy answers everyday questions with curiosity, humour and research.',
    subscriberText: '2,34 Mio. Abonnenten',
    category: 'knowledge',
  },
  {
    channelId: 'UCbxb2fqe9oNgglAoYqsYOtQ',
    title: 'Easy German',
    handle: '/@EasyGerman',
    avatarUrl:
      'https://yt3.googleusercontent.com/fZh2MSYmL5x_RXsVIcbQf62vQRi6AfX7GTn8WbWhmb6MclKTn83qnya71d0JBb6ia594NHuWVg=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/jMBmzDaN3FwplxxO9Y312pW5Tb5-7Ed99wLZciVzPDGv4phaK1nDZo9NQrt2RjV3cNC--I86ffc=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Street interviews and real-life German for learners at every level.',
    subscriberText: '3,35 Mio. Abonnenten',
    category: 'learning',
  },
  {
    channelId: 'UCxUWIEL-USsiPak0Qy6_vVg',
    title: 'Deutsch lernen mit der DW',
    handle: '/@dwlearngerman',
    avatarUrl:
      'https://yt3.googleusercontent.com/nFL8Arjas4DdVvtW8WTluYYj13XdNOtbDOJL-y7uiOmMMwS43-cIW2ajdhAJ7fl_YhdXAFving=s176-c-k-c0x00ffffff-no-rj-mo',
    bannerUrl:
      'https://yt3.googleusercontent.com/tbNSBtQWxotWxD976YX4e5sE5WyW65BgitWNiiojsXBYFWBRIBB_Kou55WAOcc3v92SAhQD6oQ=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Structured German lessons, news language and practice from Deutsche Welle.',
    subscriberText: '1,67 Mio. Abonnenten',
    category: 'learning',
  },
  {
    channelId: 'UCFqcNI0NaAA21NS9W3ExCRg',
    title: 'ZDF heute-show',
    handle: '/@heuteshow',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_kJoRIhdLomnK5jc25gknKqIPbedGXnAEdRQXqYbTQkyhs=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/1xZ8pUoidw-XoQFUrD8rfqUh1uWN-JBqoBq-a39oFsV1twExH3BoVsf_xKInwvOTTuBes4hjHw=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'Nachrichtensatire mit Oliver Welke — weekly politics and media takedowns, in clear German.',
    subscriberText: '1,89 Mio. Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCcnFmkINMo4Jmkx5mvlCh6g',
    title: 'Bundesregierung',
    handle: '/@bundesregierung',
    avatarUrl:
      'https://yt3.googleusercontent.com/xq_jPsDfHasI4nIUhNAhRot-fBFbZqP-Hm-n5ycgFc6xuOcZcHpHAHmX-VMuZv3A-5M7FXxz=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/VGBeD0Hma97RAxzzSH8SrDh8GicjzYebqkqx-BBQYYwegFsWxUAqehq5_ccYmHsJWMQavpoTfQ=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'The official federal government channel: press briefings, speeches and policy explainers.',
    subscriberText: '66.500 Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCbh5D3EdIHP4YQA5X-eK1ug',
    title: 'Deutscher Bundestag',
    handle: '/@bundestag',
    avatarUrl:
      'https://yt3.googleusercontent.com/RUpj_Pnr1Mi_X6Lyewz_rUIDWFQKVVXuudDKC0IUWt1UhpYWHPwFleiK4BaegUT7Yb6tJ4niJQ=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/F8bi8wyTcBKXC8dD3a5jtAdZ_Bl8gkBbKl5sHNoc0cHvBRVh8CjHlyJ1hYhMwPcpISlKrSga=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'Plenary debates, committee hearings and explainers from the German parliament.',
    subscriberText: '199.000 Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCjccuFbTD4hGM5V7EFg0dFg',
    title: 'MDR Aktuell',
    handle: '/@mdr-aktuell',
    avatarUrl:
      'https://yt3.googleusercontent.com/pt8uBpguzAHfZTKMfLZcw3dfL0B3FkQPNw0CUpTsGSW0LCucTtMhhKhhKclW_QQJFUOQOJF33w=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/haonMNiFxOMvsW1_cazO71EkaU321l9Y1jVCgeEZ7XtuApCmxjbgq3wuhwzQdhpYQC2mT_CpwkU=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'News, live streams and background from Thuringia, Saxony and Saxony-Anhalt.',
    subscriberText: '14.000 Abonnenten',
    category: 'news',
  },
  {
    channelId: 'UCsXVk37bltHxD1rDPwtNM8Q',
    title: 'Kurzgesagt – In a Nutshell',
    handle: '/@kurzgesagt',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_n1Ribd7LwdP_qKtqWL3ZDfIgv9M1d6g78VwpHGXVR2Ir4=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/8sT9BbnbNORM5aSzSyHDFV_1ItIwaiLq4ctD4aLeMJnLiZYNCr73eN_-0Xrhy5joVL_Ewet5=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'The English animation studio behind Kurzgesagt — science, space and big questions.',
    subscriberText: '25,8 Mio. Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCpHHy2MtCnrGaE7mirEhRvg',
    title: 'Terra Xplore',
    handle: '/@TerraXplore',
    avatarUrl:
      'https://yt3.googleusercontent.com/5vOONTJvCHm6cndKdMLxIOZ6Y3y_TCjAgkWcetqWG-1kFK4w3nc8sEPf2dsoV15eEcujSI_O-i4=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/JOatxHmwZqPlgTd81FKMFYEqFQO1O4oOT4JXelkr7Q0qXTAgZCoYbeZtEa8_EFNxL6G3fOwmpw=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'Psychology and mental health reportages with Leon Windscheid — science that touches life.',
    subscriberText: '229.000 Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCyRsespguFx242QsSpuKK6w',
    title: 'Quarks Dimension Ralph',
    handle: '/@DimensionRalph',
    avatarUrl:
      'https://yt3.googleusercontent.com/TWwkTB8iRu6fJXo0cHUkHMVghpV1j3jCIdyRaAaQMhywwWKcNr-R-Fqc9Uxrhxy8HzYZt0Wjxg=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/QkvBtmXYXh26NHhkzLB5DpzGmO_jacXZZNnCJIE4RYHqdhmYGGHjHDh2ABTMdTmScv7vbwQG8Q=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'Ralph Caspers takes on the big questions of science, the brain and the universe.',
    subscriberText: '383.000 Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCP8e6wK18jJNdJpKkeQDlsA',
    title: 'Terra X Nature',
    handle: '/@TerraX_Nature',
    avatarUrl:
      'https://yt3.googleusercontent.com/XLnsUjEStNOyEtGcwZ0zB0tmoGy7AaAlhyDWIipPZvgwHNsKk1n_2S89ya30sjWgbog0mK8nOw=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/fQaTfqRwKH4pAWa5duvyiizBmm8Yrq0Dsb-7jehh5GAXspzihUqswQfS4-6TBCn0-CQ0f0zZ=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Nature, animals and climate documentaries from ZDF’s Terra X universe.',
    subscriberText: '229.000 Abonnenten',
    category: 'science',
  },
  {
    channelId: 'UCOgPGtSnFR6GM-AkzCnxqMQ',
    title: 'funk',
    handle: '/@funk',
    avatarUrl:
      'https://yt3.googleusercontent.com/uH2ROZS9E89fosUcovgEuOwa6ImugxZLekPDY2dwWPZ7DW2lvxwY-Cm5hnfrkTtDBhySbDQmFg=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/x6w831An9eSJa1D0KZ5SXpAPf9neqW21vuCydUjXEWs6PIKbcke-0-E1XURZeaqISjrdLVcXPA=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'ARD and ZDF’s network for young audiences — news, society, science and culture.',
    subscriberText: '253.000 Abonnenten',
    category: 'knowledge',
  },
  {
    channelId: 'UC1XrG1M_hw8103zO2x-oivg',
    title: 'Galileo',
    handle: '/@GalileoOffiziell',
    avatarUrl:
      'https://yt3.googleusercontent.com/jOOP8uUA5oWawWRaPnxVuNikKpZ9xzGBZh6opFnlTWe5ty78fcqi8kHUfW6pQP8CFn6JB-48nBs=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/JbbP4Jjd2nekoebhjqZa69PoTiqnnqtsc2X7tDhrjnCRqC9h2SuETC5CYQjyShJpgdSNfMhV=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description:
      'Everyday science, superlatives and surprising experiments from ProSieben’s Galileo.',
    subscriberText: '3,33 Mio. Abonnenten',
    category: 'knowledge',
  },
  {
    channelId: 'UCp1vIBGXRf44caUfSxOjaAg',
    title: 'Wissen macht Ah!',
    handle: '/@wissenmachtah7558',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_khqHQkeBmdV0mxKqla83mPoJfwmLAlktIXMjmTT_u36Q=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/hDHxmLLIWsYFTjBEnVMbb5Ux8iWRPrpPirew_ZS_jsiFyuRgI6thGhCh8E9xiqsYLuGLhJu9=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'The WDR knowledge show for curious everyday questions, experiments and fun facts.',
    subscriberText: '5380 Abonnenten',
    category: 'knowledge',
  },
  {
    channelId: 'UCNNEMxGKV1LsKZRt4vaIbvw',
    title: 'ZDF MAGAZIN ROYALE',
    handle: '/@zdfmagazinroyale',
    avatarUrl:
      'https://yt3.googleusercontent.com/eRYw2bjStEni3evfRA4654oROFg5P4u9yvHJ_9-qdxwD2VtTIm_3BX7sRzNpmHvq9VbpEPrZ=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/J4QLd20bB7trLtHEnWKBb-T0rIH8LqZ6c7vzBvFKCoO031mnnWBmcxvVvzKk2ReVSj7hm7hU=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Jan Böhmermann’s satirical investigative magazine about power, money and media.',
    subscriberText: '1,45 Mio. Abonnenten',
    category: 'knowledge',
  },
  {
    channelId: 'UCs7N_mVUPwT24L9cgChQDhQ',
    title: 'SandRhoman Geschichte',
    handle: '/@SandRhomanGeschichte',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_kTT8rrphoKCTLmgb2CO8h1ed20jkZ15PetHdmpb90a9NU=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/ONkeQEuAAAhnVCO8pd2XEiNJR70aQHgPupAVGJz7VXmL5e9qjQptVkxPgKM2IYz9TIpNnNBq4g=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Visually rich, source-based history documentaries in German.',
    subscriberText: '151.000 Abonnenten',
    category: 'history',
  },
  {
    channelId: 'UCZwegPHTG4gvnR0WLzaq5OQ',
    title: 'Learn German with Anja',
    handle: '/@LearnGermanwithAnja',
    avatarUrl:
      'https://yt3.googleusercontent.com/ytc/AIdro_maNLsnX_35BIR9NmBQRmagk-kcGQXmvGaOBnQTjjMv8w=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/XMRjf5xM4HEmxeKpfSfYqFxlstt7BXympYRAZCgbtQIrDg4pQQehLMREs01T8woFT1dnJaCG=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Friendly German lessons with a teacher from Germany — grammar without the fear.',
    subscriberText: '1,36 Mio. Abonnenten',
    category: 'learning',
  },
  {
    channelId: 'UCsYMk_FCTGBxmwKFiCynFwg',
    title: 'Deutsch für Euch',
    handle: '/@DeutschFuerEuch',
    avatarUrl:
      'https://yt3.googleusercontent.com/Tckh2w7O6NLXR52jQvV7KSlbMMKwmXfR1Nz_wW5NeVDWsGPZ9ZC92YeyX5whSQqeVBnnm1CH=s176-c-k-c0x00ffffff-no-rj',
    bannerUrl:
      'https://yt3.googleusercontent.com/DXjQa9f_cQ7TmDJgKC3cyUW_TCSU3XJTQ0CW0WecAwK2Vg8hs2GNGthnBlCD_mo7OHS2ygDGkQ=w2560-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    description: 'Grammar, listening and vocabulary for learners of German, from A1 to advanced.',
    subscriberText: '276.000 Abonnenten',
    category: 'learning',
  },
]
