/**
 * Every message automation can send. `email` and `inApp` are the defaults; the
 * Owner can mute either. Farmers see their bookings in their own portal, so they only receive email.
 * The wording here can be replaced in the automation settings.
 */
const farmer = (label, en, hi) => ({
  audience: 'Farmer',
  label,
  English: { subject: en[0], body: en[1] },
  Hindi: { subject: hi[0], body: hi[1] },
});
/** Team messages are written where they happen; Hindi adds one simple line. */
const team = (audience, label, hindi) => ({
  audience,
  label,
  hindi,
});
export const messages = {
  'request.received': farmer(
    'Request received',
    [
      'We received your rental request',
      'Hello {{farmer}}, your request for {{service}} is registered. We will confirm the machine and operator for you.',
    ],
    [
      'आपका अनुरोध मिल गया है',
      'नमस्ते {{farmer}}, {{service}} के लिए आपका अनुरोध दर्ज हो गया है। मशीन और ऑपरेटर तय होते ही हम आपको बताएंगे।',
    ],
  ),
  'request.waiting': farmer(
    'Request waiting for a machine',
    [
      'Your request is in the waiting list',
      'Hello {{farmer}}, no suitable machine and operator are free for {{service}} at the time you asked for. Your request keeps its place and we will confirm it as soon as one is free.',
    ],
    [
      'आपका अनुरोध प्रतीक्षा सूची में है',
      'नमस्ते {{farmer}}, {{service}} के लिए चुने गए समय पर मशीन या ऑपरेटर खाली नहीं है। आपका क्रम सुरक्षित है। मशीन खाली होते ही हम पक्का करेंगे।',
    ],
  ),
  'booking.confirmed': farmer(
    'Booking confirmed',
    [
      'Your booking {{booking}} is confirmed',
      'Hello {{farmer}}, your booking for {{service}} is confirmed. Please keep the field ready at the start time.',
    ],
    [
      'आपकी बुकिंग {{booking}} पक्की हो गई है',
      'नमस्ते {{farmer}}, {{service}} के लिए आपकी बुकिंग पक्की हो गई है। कृपया तय समय पर खेत तैयार रखें।',
    ],
  ),
  'booking.rescheduled': farmer(
    'Booking rescheduled',
    [
      'Your booking {{booking}} has a new time',
      'Hello {{farmer}}, the time of your booking for {{service}} has changed. Please see the new time below.',
    ],
    [
      'आपकी बुकिंग {{booking}} का समय बदल गया है',
      'नमस्ते {{farmer}}, {{service}} की बुकिंग का समय बदल गया है। नया समय नीचे देखें।',
    ],
  ),
  'booking.cancelled': farmer(
    'Booking cancelled',
    [
      'Your booking {{booking}} is cancelled',
      'Hello {{farmer}}, your booking for {{service}} has been cancelled.',
    ],
    [
      'आपकी बुकिंग {{booking}} रद्द हो गई है',
      'नमस्ते {{farmer}}, {{service}} के लिए आपकी बुकिंग रद्द कर दी गई है।',
    ],
  ),
  'job.confirm': farmer(
    'Field work done, please confirm',
    [
      'Please confirm the field work for {{booking}}',
      'Hello {{farmer}}, the field work for {{service}} is finished. Please check the measurement and confirm it. Your bill is made only after this.',
    ],
    [
      'कृपया {{booking}} के काम की पुष्टि करें',
      'नमस्ते {{farmer}}, {{service}} का काम पूरा हो गया है। कृपया नाप देखकर पुष्टि करें। बिल इसके बाद ही बनेगा।',
    ],
  ),
  'invoice.issued': farmer(
    'Job completed and invoice',
    [
      'Your bill {{invoice}} for {{service}}',
      'Hello {{farmer}}, the job is complete and your bill is ready.',
    ],
    [
      '{{service}} का आपका बिल {{invoice}}',
      'नमस्ते {{farmer}}, काम पूरा हो गया है और आपका बिल तैयार है।',
    ],
  ),
  'payment.received': farmer(
    'Payment received',
    [
      'We received your payment for {{invoice}}',
      'Hello {{farmer}}, thank you. Your payment is recorded.',
    ],
    [
      '{{invoice}} का भुगतान मिल गया है',
      'नमस्ते {{farmer}}, धन्यवाद। आपका भुगतान दर्ज हो गया है।',
    ],
  ),
  'payment.reminder': farmer(
    'Payment reminder',
    [
      'Payment reminder for {{invoice}}',
      'Hello {{farmer}}, a balance is still open on your bill. If you have already paid, please ignore this message.',
    ],
    [
      '{{invoice}} के भुगतान की याद',
      'नमस्ते {{farmer}}, आपके बिल पर कुछ राशि बाकी है। यदि आपने भुगतान कर दिया है तो इस संदेश को छोड़ दें।',
    ],
  ),
  'tool.return': farmer(
    'Tool return overdue',
    [
      'Please return the rented tool for {{booking}}',
      'Hello {{farmer}}, the hire time of your tool has ended. Please return it to the rental office.',
    ],
    [
      'कृपया {{booking}} का औज़ार लौटाएं',
      'नमस्ते {{farmer}}, आपके औज़ार का किराया समय पूरा हो गया है। कृपया उसे कार्यालय में लौटा दें।',
    ],
  ),
  'request.link': farmer(
    'Website request confirmation',
    [
      'Confirm your rental request',
      'Hello {{farmer}}, a request for {{service}} was made with your phone number. Open the link to choose your field and confirm. If this was not you, ignore this message.',
    ],
    [
      'अपने अनुरोध की पुष्टि करें',
      'नमस्ते {{farmer}}, आपके फ़ोन नंबर से {{service}} का अनुरोध किया गया है। खेत चुनकर पुष्टि करने के लिए लिंक खोलें। यदि यह आपने नहीं किया तो इसे छोड़ दें।',
    ],
  ),
  'duty.assigned': team('Operator', 'New duty', 'आपको नया काम मिला है।'),
  'duty.updated': team('Operator', 'Duty updated', 'आपके काम में बदलाव हुआ है।'),
  'duty.rescheduled': team(
    'Operator',
    'Duty rescheduled',
    'आपके काम का समय बदल गया है।',
  ),
  'duty.cancelled': team(
    'Operator',
    'Duty cancelled or reassigned',
    'यह काम अब आपको नहीं करना है।',
  ),
  'duty.instructions': team(
    'Operator',
    'New instructions',
    'कार्यालय से नया निर्देश आया है।',
  ),
  'duty.reminder': team(
    'Operator',
    'Upcoming duty reminder',
    'आपका अगला काम जल्द शुरू होगा।',
  ),
  'repair.reported': team(
    'Mechanic',
    'New breakdown',
    'मशीन खराब होने की सूचना आई है।',
  ),
  'repair.assigned': team(
    'Mechanic',
    'Maintenance assignment',
    'आपको मरम्मत का काम मिला है।',
  ),
  'service.due': team(
    'Mechanic',
    'Service due',
    'मशीन की सर्विस का समय हो गया है।',
  ),
  'parts.requested': team(
    'Stock',
    'Spare parts requirement',
    'स्पेयर पार्ट की ज़रूरत है।',
  ),
  'parts.low': team('Stock', 'Low stock', 'स्टॉक कम है।'),
  'parts.issued': team(
    'Mechanic',
    'Spare part decision',
    'स्पेयर पार्ट के अनुरोध पर निर्णय हुआ है।',
  ),
  'request.new': team('Staff', 'New rental request', 'नया अनुरोध आया है।'),
  'booking.changed': team('Staff', 'Booking changes', 'बुकिंग में बदलाव हुआ है।'),
  'task.assigned': team('Staff', 'Task assigned', 'आपको नया काम सौंपा गया है।'),
  'manager.confirmed': team(
    'Manager',
    'Booking confirmed automatically',
    'बुकिंग पक्की हो गई है।',
  ),
  'manager.allocation': team(
    'Manager',
    'Allocation needs attention',
    'आवंटन पर ध्यान दें।',
  ),
  'manager.operator': team(
    'Manager',
    'Operator unavailable',
    'ऑपरेटर उपलब्ध नहीं है।',
  ),
  'manager.breakdown': team('Manager', 'Breakdown', 'मशीन खराब हो गई है।'),
  'manager.reschedule': team(
    'Manager',
    'Schedule changed or proposed',
    'समय-सारणी में बदलाव है।',
  ),
  'manager.delayed': team('Manager', 'Job delayed', 'काम में देरी हो रही है।'),
  'manager.completed': team('Manager', 'Job completed', 'काम पूरा हो गया है।'),
  'manager.verify': team(
    'Manager',
    'Work waiting for approval',
    'आपकी मंज़ूरी बाकी है।',
  ),
  'manager.payment': team(
    'Manager',
    'Payment needs attention',
    'भुगतान पर ध्यान दें।',
  ),
  'tool.overdue': team('Staff', 'Tool not returned', 'औज़ार वापस नहीं आया है।'),
  'automation.failed': {
    ...team('Manager', 'Automation failure', 'स्वचालित काम में गड़बड़ी हुई है।'),
    // Reporting a broken email service by email would only add to the queue.
    inAppOnly: true,
  },
  'report.summary': team('Management', 'Summary reports', 'सारांश रिपोर्ट।'),
};
export const fill = (template, values) =>
  template.replace(/\{\{(\w+)\}\}/g, (_all, name) => values[name] ?? '');
