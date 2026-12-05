# Clinic dashboard guide / क्लिनिक डैशबोर्ड गाइड

## English

### Sign in

Open the private `/admin.html` address shared by the clinic owner and choose **Sign in with Google**. Use an email address the owner has added to the server-side admin list. There is no public Admin link on the website. If the account is not approved, the dashboard will sign it out without returning private records.

### Handle appointment requests

New requests are marked **New**. Search by customer name, email, phone, or appointment reference. Use the status and requested-date filters, and Previous/Next to browse pages.

For each request, review the preferred time and reason. Use **Call** or **WhatsApp** to contact the customer; the appointment is not confirmed until the clinic and customer agree on a time. Move through **New → Contacted → Confirmed → Completed**, or choose **Cancelled** / **No-show** when appropriate. Add internal notes and press **Save**.

Use **Export CSV** to download appointment requests. Treat the file as confidential customer data and store it only in an approved clinic location.

### FAQ activity and sign-out

The FAQ table shows anonymous topic, language, and time, with date filters. It does not contain visitor names or chat messages. Use **Export FAQ CSV** if a copy is needed.

Choose **Sign out** when finished. The dashboard signs out after 15 minutes without activity. Staff accounts, if configured, can view FAQ activity only and cannot see appointment records.

### Old requests

If a retention period is configured, Vercel automatically deletes appointment requests after that period. Admins can also run the confirmed cleanup from the dashboard. Deletion cannot be undone. Ask the clinic owner before changing retention settings.

## हिंदी

### साइन इन

क्लिनिक मालिक द्वारा साझा किया गया निजी `/admin.html` पता खोलें और **Google से साइन इन करें** चुनें। उसी ईमेल खाते का उपयोग करें जिसे मालिक ने सर्वर की एडमिन अनुमति सूची में जोड़ा है। वेबसाइट पर सार्वजनिक एडमिन लिंक नहीं है। अनुमति न होने पर डैशबोर्ड निजी रिकॉर्ड दिखाए बिना खाते को साइन आउट कर देगा।

### अपॉइंटमेंट अनुरोध संभालना

नए अनुरोधों की स्थिति **नया** होती है। ग्राहक का नाम, ईमेल, फोन या अपॉइंटमेंट संदर्भ खोजें। स्थिति और अनुरोधित तारीख़ के फ़िल्टर तथा पिछले/अगले पृष्ठ का उपयोग करें।

हर अनुरोध का पसंदीदा समय और कारण देखें। ग्राहक से संपर्क करने के लिए **कॉल** या **WhatsApp** चुनें। क्लिनिक और ग्राहक के समय पर सहमत होने तक अपॉइंटमेंट पक्का नहीं होता। स्थिति को **नया → संपर्क किया → पुष्टि हुई → पूरा हुआ** करें, या ज़रूरत पड़ने पर **रद्द** / **नहीं आए** चुनें। निजी नोट जोड़कर **सहेजें** दबाएँ।

अपॉइंटमेंट अनुरोध डाउनलोड करने के लिए **Export CSV** चुनें। इसमें ग्राहक की गोपनीय जानकारी होती है; फ़ाइल केवल क्लिनिक द्वारा स्वीकृत स्थान पर रखें।

### FAQ गतिविधि और साइन आउट

FAQ तालिका में गुमनाम विषय, भाषा और समय दिखते हैं; तारीख़ फ़िल्टर भी उपलब्ध हैं। इसमें आगंतुक का नाम या चैट संदेश नहीं होता। ज़रूरत होने पर **Export FAQ CSV** से फ़ाइल डाउनलोड करें।

काम पूरा होने पर **साइन आउट** चुनें। 15 मिनट तक गतिविधि न होने पर डैशबोर्ड अपने-आप साइन आउट हो जाता है। कॉन्फ़िगर किए गए स्टाफ खाते केवल FAQ गतिविधि देख सकते हैं; उन्हें अपॉइंटमेंट रिकॉर्ड नहीं दिखते।

### पुराने अनुरोध

यदि डेटा रखने की अवधि कॉन्फ़िगर है, तो Vercel उस अवधि के बाद अपॉइंटमेंट अनुरोध अपने-आप हटाता है। एडमिन डैशबोर्ड से भी पुष्टि के बाद पुराने अनुरोध हटा सकते हैं। हटाने के बाद डेटा वापस नहीं लाया जा सकता। अवधि बदलने से पहले क्लिनिक मालिक से पूछें।
