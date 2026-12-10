export type Theme = { id:string; name:string; category:string; description:string; image:string; accent:string; featured?:boolean };
export type ScheduleItem = { time:string; title:string };
export type EventRecord = {
  id:number; title:string; slug:string; category:string; host_names:string|null; event_date:string|null; time:string|null;
  venue_name:string|null; venue_address:string|null; venue_city:string|null; venue_maps_url:string|null;
  description:string|null; subtitle:string|null; status:'draft'|'published'; cover_image:string|null;
  gallery:string[]; schedule:ScheduleItem[]; template_id:string|null; animation_id:string; rsvp_enabled:boolean; rsvp_note:string|null;
  accent:string|null; accent_soft:string|null; date_created:string;
  guest_count?:number; yes_count?:number; checked_in_count?:number;
};
export type PublicEvent = Omit<EventRecord,'id'|'status'>;
export type GuestRecord = {
  id:number; event:number; event_title?:string; name:string; contact:string|null; allowed_companions:number;
  checked_in:number; checked_in_at:string|null; checkin_pin:string; rsvp_status:'pending'|'yes'|'no'; rsvp_message:string|null; date_created:string;
};
export type Stats = { events:number; published:number; guests:number; yes:number; no:number; pending:number; checked_in:number; expected_people:number };
