
(function(){
  'use strict';
  var COPY={
    en:{language:'Language',connectTitle:'Connect another admin device',connectText:'Scan the Cloud Sync Join QR from your admin account.',scan:'Scan QR code',trustNote:'For a trusted device controlled by the administrator.',manualConnect:'Connect',manualHint:'Camera unavailable — paste the admin Join QR link here:',cameraStarting:'Starting camera…',cameraUnavailable:'QR camera is unavailable. Paste the Join QR link below.',scanJoin:'📷 Scan the Join QR shown by the admin.',cameraDenied:'Camera access was denied. Paste the Join QR link below.',invalidQr:'This is not a valid AYM Cloud Sync Join QR. Scan the code shown in the admin account.',joinConfirm:'This QR copies the admin Cloud Sync configuration and connects this phone to the shared ledger. Continue only on a trusted admin device. Continue?',joinFailed:'Could not connect: the QR is invalid or its Cloud Sync settings are incomplete.',joined:'✅ Cloud connected. The ledger is syncing.'},
    gu:{language:'ભાષા',connectTitle:'બીજા એડમિન ડિવાઇસને જોડો',connectText:'એડમિન એકાઉન્ટમાં દેખાતો Cloud Sync Join QR સ્કેન કરો.',scan:'QR સ્કેન કરો',trustNote:'આ વિકલ્પ વિશ્વાસપાત્ર એડમિનના પોતાના ડિવાઇસ માટે છે.',manualConnect:'કનેક્ટ કરો',manualHint:'કૅમેરા ઉપલબ્ધ નથી — એડમિનનું Join QR link અહીં પેસ્ટ કરો:',cameraStarting:'કૅમેરા શરૂ થાય છે…',cameraUnavailable:'QR કૅમેરા ઉપલબ્ધ નથી. નીચે Join QR link પેસ્ટ કરો.',scanJoin:'📷 એડમિન દ્વારા બતાવેલો Join QR સ્કેન કરો.',cameraDenied:'કૅમેરાની પરવાનગી મળી નથી. નીચે Join QR link પેસ્ટ કરો.',invalidQr:'આ AYM Cloud Sync Join QR માન્ય નથી. એડમિન એકાઉન્ટમાં બતાવેલો કોડ સ્કેન કરો.',joinConfirm:'આ QR એડમિનનું Cloud Sync સેટિંગ આ ફોનમાં નકલ કરીને તેને શેર કરેલા હિસાબ સાથે જોડશે. ફક્ત વિશ્વાસપાત્ર એડમિન ડિવાઇસ પર જ ચાલુ રાખો. ચાલુ રાખવું છે?',joinFailed:'કનેક્શન ન થયું: QR અમાન્ય છે અથવા Cloud Syncનું સેટિંગ અધૂરું છે.',joined:'✅ Cloud જોડાયું. હિસાબ સિંક થઈ રહ્યો છે.'},
    hi:{language:'भाषा',connectTitle:'दूसरा एडमिन डिवाइस जोड़ें',connectText:'एडमिन खाते में दिख रहा Cloud Sync Join QR स्कैन करें.',scan:'QR स्कैन करें',trustNote:'यह विकल्प एडमिन के भरोसेमंद डिवाइस के लिए है.',manualConnect:'कनेक्ट करें',manualHint:'कैमरा उपलब्ध नहीं — एडमिन का Join QR link यहाँ पेस्ट करें:',cameraStarting:'कैमरा शुरू हो रहा है…',cameraUnavailable:'QR कैमरा उपलब्ध नहीं है। नीचे Join QR link पेस्ट करें.',scanJoin:'📷 एडमिन द्वारा दिखाया गया Join QR स्कैन करें.',cameraDenied:'कैमरा अनुमति नहीं मिली। नीचे Join QR link पेस्ट करें.',invalidQr:'यह मान्य AYM Cloud Sync Join QR नहीं है। एडमिन खाते में दिखाया गया कोड स्कैन करें.',joinConfirm:'यह QR एडमिन का Cloud Sync कॉन्फ़िगरेशन कॉपी करके इस फोन को साझा खाते से जोड़ेगा। केवल भरोसेमंद एडमिन डिवाइस पर जारी रखें। जारी रखें?',joinFailed:'कनेक्शन नहीं हुआ: QR अमान्य है या Cloud Sync सेटिंग अधूरी है.',joined:'✅ Cloud जुड़ गया। खाता सिंक हो रहा है.'}
  };
  COPY.en.appTitle='Open or install the app';
  COPY.en.appText='Scan this code with another phone to open the app, then install it from your browser if available.';
  COPY.en.appQrAlt='QR code to open AYM Smart Ledger';
  COPY.en.openApp='Open app';
  COPY.en.appInstallNote='Android: browser menu > Install app. iPhone: Share > Add to Home Screen.';
  COPY.gu.appTitle='એપ ખોલો અથવા ઇન્સ્ટોલ કરો';
  COPY.gu.appText='બીજા ફોનથી આ કોડ સ્કેન કરીને એપ ખોલો; બ્રાઉઝરમાં વિકલ્પ મળે તો ઇન્સ્ટોલ કરો.';
  COPY.gu.appQrAlt='AYM Smart Ledger ખોલવા માટેનો QR કોડ';
  COPY.gu.openApp='એપ ખોલો';
  COPY.gu.appInstallNote='Android: બ્રાઉઝર મેનૂ > Install app. iPhone: Share > Add to Home Screen.';
  COPY.hi.appTitle='ऐप खोलें या इंस्टॉल करें';
  COPY.hi.appText='दूसरे फोन से यह कोड स्कैन करके ऐप खोलें; ब्राउज़र में विकल्प मिले तो इंस्टॉल करें।';
  COPY.hi.appQrAlt='AYM Smart Ledger खोलने के लिए QR कोड';
  COPY.hi.openApp='ऐप खोलें';
  COPY.hi.appInstallNote='Android: ब्राउज़र मेनू > Install app. iPhone: Share > Add to Home Screen.';
  COPY.en.partyQrTitle='Party app QR';
  COPY.gu.partyQrTitle='બધા પાર્ટી માટે એપ QR';
  COPY.hi.partyQrTitle='सभी पार्टी के लिए ऐप QR';
  COPY.en.partyQrButton='Party App QR';
  COPY.gu.partyQrButton='પાર્ટી એપ QR';
  COPY.hi.partyQrButton='पार्टी ऐप QR';
  COPY.en.partyQrHeading='One QR for every Party';
  COPY.gu.partyQrHeading='બધી પાર્ટી માટે એક જ QR';
  COPY.hi.partyQrHeading='हर पार्टी के लिए एक QR';
  COPY.en.partyQrText='Scan the shared code to open the app. Sign in with your registered mobile or email and Party password.';
  COPY.gu.partyQrText='શેર કરેલો QR સ્કેન કરીને એપ ખોલો. નોંધાયેલા મોબાઇલ કે ઈમેલ અને Party પાસવર્ડથી લોગિન કરો.';
  COPY.hi.partyQrText='ऐप खोलने के लिए साझा QR स्कैन करें। पंजीकृत मोबाइल या ईमेल और Party पासवर्ड से लॉगिन करें।';
  COPY.en.partyQrPublicLabel='APP LINK ONLY · NO ACCOUNT DATA'; COPY.gu.partyQrPublicLabel='માત્ર એપ લિંક · એકાઉન્ટ ડેટા નહીં'; COPY.hi.partyQrPublicLabel='केवल ऐप लिंक · खाता डेटा नहीं';
  COPY.en.partyQrPrivacy='This is one public app link for all parties. It contains no account password or Cloud Sync key.';
  COPY.gu.partyQrPrivacy='આ બધી પાર્ટી માટેની જાહેર એપ લિંક છે. તેમાં એકાઉન્ટનો પાસવર્ડ કે Cloud Sync key નથી.';
  COPY.hi.partyQrPrivacy='यह सभी पार्टी के लिए सार्वजनिक ऐप लिंक है। इसमें खाते का पासवर्ड या Cloud Sync key नहीं है।';
  COPY.en.downloadPartyQr='Download QR image';
  COPY.gu.downloadPartyQr='QR ઇમેજ ડાઉનલોડ કરો';
  COPY.hi.downloadPartyQr='QR इमेज डाउनलोड करें';
  COPY.en.appSettingsTitle='App installation';
  COPY.gu.appSettingsTitle='એપ ઇન્સ્ટોલેશન';
  COPY.hi.appSettingsTitle='ऐप इंस्टॉलेशन';
  COPY.en.appSettingsSeparate='This QR opens the app only. To connect a trusted admin device to shared data, use the separate Join QR under Settings → Cloud Sync.';
  COPY.gu.appSettingsSeparate='આ QR માત્ર એપ ખોલે છે. વિશ્વાસપાત્ર એડમિન ડિવાઇસને શેર કરેલા ડેટા સાથે જોડવા Settings → Cloud Syncમાં અલગ Join QR વાપરો.';
  COPY.hi.appSettingsSeparate='यह QR केवल ऐप खोलता है। भरोसेमंद एडमिन डिवाइस को साझा डेटा से जोड़ने के लिए Settings → Cloud Sync में अलग Join QR इस्तेमाल करें।';
  COPY.en.createJoinQr='Create Join QR';
  COPY.gu.createJoinQr='Join QR બનાવો';
  COPY.hi.createJoinQr='Join QR बनाएँ';
  COPY.en.downloadSyncConfig='Download sync-config.json';
  COPY.gu.downloadSyncConfig='sync-config.json ડાઉનલોડ કરો';
  COPY.hi.downloadSyncConfig='sync-config.json डाउनलोड करें';
  COPY.en.cloudJoinTitle='Connect another trusted admin device';
  COPY.gu.cloudJoinTitle='બીજું વિશ્વાસપાત્ર એડમિન ડિવાઇસ જોડો';
  COPY.hi.cloudJoinTitle='दूसरा भरोसेमंद एडमिन डिवाइस जोड़ें';
  COPY.en.cloudJoinHint='Use the Join QR only on a trusted admin device. It contains Cloud Sync settings; do not share it with party/member accounts.';
  COPY.gu.cloudJoinHint='Join QR ફક્ત વિશ્વાસપાત્ર એડમિન ડિવાઇસ પર વાપરો. તેમાં Cloud Sync સેટિંગ હોય છે; પાર્ટી/સભ્ય એકાઉન્ટ સાથે શેર ન કરો.';
  COPY.hi.cloudJoinHint='Join QR केवल भरोसेमंद एडमिन डिवाइस पर इस्तेमाल करें। इसमें Cloud Sync सेटिंग होती है; पार्टी/सदस्य खातों के साथ साझा न करें।';
  COPY.en.partyOtpLogin='Mobile + Party password sign-in';
   COPY.gu.partyOtpLogin='મોબાઇલ + Party પાસવર્ડથી લોગિન';
   COPY.hi.partyOtpLogin='मोबाइल + Party पासवर्ड से लॉगिन';
  COPY.en.brandTagline='Income, expenses, loans and instalments — all in one place.';
  COPY.gu.brandTagline='આવક, જાવક, લોન અને હપ્તાનો હિસાબ — એક જ જગ્યાએ, સરળ અને સુરક્ષિત.';
  COPY.hi.brandTagline='आय, खर्च, लोन और किस्तों का हिसाब — सब एक ही जगह।';
  COPY.en.featureDaily='Daily income and expense notes'; COPY.gu.featureDaily='દૈનિક આવક–જાવકની નોંધ'; COPY.hi.featureDaily='दैनिक आय–खर्च की एंट्री';
  COPY.en.featureLoans='Loans, instalments and guarantors'; COPY.gu.featureLoans='લોન, હપ્તા અને જામીનદાર વ્યવસ્થા'; COPY.hi.featureLoans='लोन, किस्तें और गारंटर';
  COPY.en.featureReports='Reports and account history'; COPY.gu.featureReports='રિપોર્ટ અને હિસાબનો ઇતિહાસ'; COPY.hi.featureReports='रिपोर्ट और खाते का इतिहास';
  COPY.en.adminLogin='Admin login'; COPY.gu.adminLogin='એડમિન લોગિન'; COPY.hi.adminLogin='एडमिन लॉगिन';
  COPY.en.partyLogin='Party login'; COPY.gu.partyLogin='પાર્ટી લોગિન'; COPY.hi.partyLogin='पार्टी लॉगिन';
  COPY.en.usernameMobile='EMAIL / MOBILE / USERNAME'; COPY.gu.usernameMobile='ઈમેલ / મોબાઇલ / યુઝરનેમ'; COPY.hi.usernameMobile='ईमेल / मोबाइल / यूज़रनेम';
  COPY.en.registeredMobile='REGISTERED MOBILE'; COPY.gu.registeredMobile='નોંધાયેલ મોબાઇલ'; COPY.hi.registeredMobile='पंजीकृत मोबाइल';
  COPY.en.registeredEmail='REGISTERED EMAIL'; COPY.gu.registeredEmail='નોંધાયેલ ઈમેલ'; COPY.hi.registeredEmail='पंजीकृत ईमेल';
  COPY.en.passwordLabel='PASSWORD'; COPY.gu.passwordLabel='પાસવર્ડ'; COPY.hi.passwordLabel='पासवर्ड';
  COPY.en.adminUsernamePlaceholder='Enter your registered email, mobile or username'; COPY.gu.adminUsernamePlaceholder='નોંધાયેલો ઈમેલ, મોબાઇલ નંબર કે યુઝરનેમ લખો'; COPY.hi.adminUsernamePlaceholder='पंजीकृत ईमेल, मोबाइल या यूज़रनेम लिखें';
  COPY.en.adminPasswordPlaceholder='Enter your password'; COPY.gu.adminPasswordPlaceholder='તમારો પાસવર્ડ લખો'; COPY.hi.adminPasswordPlaceholder='अपना पासवर्ड दर्ज करें';
  COPY.en.partyMobilePlaceholder='Enter your registered mobile'; COPY.gu.partyMobilePlaceholder='તમારો નોંધાયેલ મોબાઇલ લખો'; COPY.hi.partyMobilePlaceholder='अपना पंजीकृत मोबाइल दर्ज करें';
  COPY.en.partyPasswordLabel='PARTY PASSWORD'; COPY.gu.partyPasswordLabel='પાર્ટી પાસવર્ડ'; COPY.hi.partyPasswordLabel='पार्टी पासवर्ड';
  COPY.en.partyPasswordPlaceholder='Enter your Party password'; COPY.gu.partyPasswordPlaceholder='તમારો Party પાસવર્ડ લખો'; COPY.hi.partyPasswordPlaceholder='अपना Party पासवर्ड दर्ज करें';
  COPY.en.partyEmailPlaceholder='Enter your registered email'; COPY.gu.partyEmailPlaceholder='તમારો નોંધાયેલ ઈમેલ લખો'; COPY.hi.partyEmailPlaceholder='अपना पंजीकृत ईमेल दर्ज करें';
  COPY.en.adminLoginButton='Log in'; COPY.gu.adminLoginButton='લોગિન કરો'; COPY.hi.adminLoginButton='लॉग इन';
  COPY.en.otpDeliveryNote='Use the mobile number or username on your account and your password.'; COPY.gu.otpDeliveryNote='ખાતા પર નોંધાયેલો મોબાઇલ નંબર કે યુઝરનેમ અને તમારો પાસવર્ડ વાપરો.'; COPY.hi.otpDeliveryNote='खाते पर पंजीकृत मोबाइल नंबर या यूज़रनेम और अपना पासवर्ड डालें';
  COPY.en.partyOtpHelp='Forgot your password? Type your registered mobile number above and tap “Password forgotten?” — we send a code to the e-mail saved on your Party record, and that code sets a new Party password.'; COPY.gu.partyOtpHelp='પાસવર્ડ ભૂલાયો? ઉપર તમારો નોંધાયેલ મોબાઇલ નંબર લખી “પાસવર્ડ ભૂલાયો?” દબાવો — તમારા Party રેકોર્ડમાં નોંધાયેલા ઈમેલ પર કોડ જશે, અને એ કોડ ચકાસ્યા પછી નવો Party પાસવર્ડ બનાવી શકશો.'; COPY.hi.partyOtpHelp='पासवर्ड भूल गए? ऊपर अपना पंजीकृत मोबाइल नंबर लिखकर “पासवर्ड भूल गए?” दबाएँ — आपके Party रिकॉर्ड में दर्ज ईमेल पर कोड जाएगा, और वह कोड जाँचने के बाद नया Party पासवर्ड बना सकते हैं।';
  COPY.en.mobilePartyQrNote='The same public QR works for every Party. Never scan the Admin Cloud Join QR.'; COPY.gu.mobilePartyQrNote='આ જ જાહેર QR દરેક પાર્ટી માટે છે. Adminનું Cloud Join QR સ્કેન ન કરો.'; COPY.hi.mobilePartyQrNote='यह सार्वजनिक QR हर पार्टी के लिए है। Admin का Cloud Join QR स्कैन न करें।';
  COPY.en.createPartyAccount='Create Party account'; COPY.gu.createPartyAccount='પાર્ટી ખાતું બનાવો'; COPY.hi.createPartyAccount='पार्टी खाता बनाएँ';
  COPY.en.registerPartyMobile='New Party Registration (Verify Mobile)'; COPY.gu.registerPartyMobile='નવું પાર્ટી રજિસ્ટ્રેશન (મોબાઇલથી)'; COPY.hi.registerPartyMobile='नया पार्टी रजिस्ट्रेशन (मोबाइल से)';
  COPY.en.setupPartyPassword='Password forgotten?'; COPY.gu.setupPartyPassword='પાસવર્ડ ભૂલાયો?'; COPY.hi.setupPartyPassword='पासवर्ड भूल गए?';
  COPY.en.verifyPartyMobile='Verify mobile'; COPY.gu.verifyPartyMobile='મોબાઇલ ચકાસો'; COPY.hi.verifyPartyMobile='मोबाइल सत्यापित करें';
  COPY.en.needHelp='Need help?'; COPY.gu.needHelp='મદદ જોઈએ?'; COPY.hi.needHelp='मदद चाहिए?';
  COPY.en.partyHelp='Ask your Admin to confirm your registered email and mobile.'; COPY.gu.partyHelp='તમારો ઈમેલ અને મોબાઇલ નોંધાયેલા છે કે નહીં તે Adminને પૂછો.'; COPY.hi.partyHelp='Admin से अपना दर्ज ईमेल और मोबाइल जाँचने को कहें।';
  COPY.en.createAdmin='Create new Admin'; COPY.gu.createAdmin='નવો એડમિન બનાવો'; COPY.hi.createAdmin='नया एडमिन बनाएँ';
    COPY.en.backupSyncTitle='Backup and sync'; COPY.gu.backupSyncTitle='સરળ બેકઅપ અને સિંક'; COPY.hi.backupSyncTitle='आसान बैकअप और सिंक';
    COPY.en.backupSyncDescription='Transfer data between devices with a backup file.'; COPY.gu.backupSyncDescription='બેકઅપ ફાઇલથી એક ડિવાઇસનો ડેટા બીજા ડિવાઇસમાં મોકલો.'; COPY.hi.backupSyncDescription='बैकअप फ़ाइल से एक डिवाइस का डेटा दूसरे डिवाइस पर भेजें।';
    COPY.en.backupLocalTitle='Create or restore a backup'; COPY.gu.backupLocalTitle='બેકઅપ બનાવો અથવા Restore કરો'; COPY.hi.backupLocalTitle='बैकअप बनाएँ या Restore करें';
    COPY.en.backupLocalDescription='Download a JSON file or restore one on this device.'; COPY.gu.backupLocalDescription='JSON ફાઇલ ડાઉનલોડ કરો અથવા આ ડિવાઇસમાં Restore કરો.'; COPY.hi.backupLocalDescription='JSON फ़ाइल डाउनलोड करें या इस डिवाइस पर Restore करें।';
    COPY.en.backupDownload='Download backup'; COPY.gu.backupDownload='બેકઅપ ડાઉનલોડ'; COPY.hi.backupDownload='बैकअप डाउनलोड';
    COPY.en.backupRestore='Restore from file'; COPY.gu.backupRestore='ફાઇલમાંથી Restore'; COPY.hi.backupRestore='फ़ाइल से Restore';
    COPY.en.backupLastNone='No backup downloaded on this device yet.'; COPY.gu.backupLastNone='આ ડિવાઇસ પર હજી બેકઅપ નથી.'; COPY.hi.backupLastNone='इस डिवाइस पर अभी बैकअप नहीं है।';
    COPY.en.backupLastSaved='Last backup downloaded'; COPY.gu.backupLastSaved='છેલ્લો બેકઅપ'; COPY.hi.backupLastSaved='अंतिम बैकअप';
       COPY.en.backupCloudTitle='Move data to another device'; COPY.gu.backupCloudTitle='બીજા ડિવાઇસમાં ડેટા મોકલો'; COPY.hi.backupCloudTitle='दूसरे डिवाइस पर डेटा भेजें';
   COPY.en.syncFileStep1='Download a backup on this device.'; COPY.gu.syncFileStep1='આ ડિવાઇસમાં બેકઅપ ડાઉનલોડ કરો.'; COPY.hi.syncFileStep1='इस डिवाइस पर बैकअप डाउनलोड करें।';
   COPY.en.syncFileStep2='Send the JSON file to the other device.'; COPY.gu.syncFileStep2='JSON ફાઇલ બીજા ડિવાઇસમાં મોકલો.'; COPY.hi.syncFileStep2='JSON फ़ाइल दूसरे डिवाइस पर भेजें।';
   COPY.en.syncFileStep3='Open this page there and restore the file.'; COPY.gu.syncFileStep3='ત્યાં આ એપ ખોલી ફાઇલ Restore કરો.'; COPY.hi.syncFileStep3='वहाँ ऐप खोलकर फ़ाइल Restore करें।';
   COPY.en.syncManualNote='Repeat these steps to transfer later changes. File sync is manual.'; COPY.gu.syncManualNote='પછીના ફેરફારો મોકલવા આ પગલાં ફરી કરો. ફાઇલ Sync હાથેથી થાય છે.'; COPY.hi.syncManualNote='बाद के बदलाव भेजने के लिए ये चरण दोहराएँ। फ़ाइल Sync हाथ से होता है।';
   COPY.en.cloudSyncDesc='Optional automatic sync: configure JSONBin, My Server, or GitHub. For file transfer, use Backup and restore above.'; COPY.gu.cloudSyncDesc='વૈકલ્પિક automatic sync માટે JSONBin, My Server અથવા GitHub ગોઠવો. ફાઇલથી device બદલવા ઉપરનું Backup અને Restore વાપરો.'; COPY.hi.cloudSyncDesc='वैकल्पिक automatic sync के लिए JSONBin, My Server या GitHub सेट करें। फ़ाइल से डिवाइस बदलने के लिए ऊपर Backup और restore उपयोग करें।';COPY.en.forgotPassword='Forgot password?'; COPY.gu.forgotPassword='પાસવર્ડ ભૂલી ગયા?'; COPY.hi.forgotPassword='पासवर्ड भूल गए?';
   function currentLang(){try{var value=localStorage.getItem('aym_lang_v1')||'en';return COPY[value]?value:'en';}catch(e){return 'en';}}
  window.aymLoginCopy=function(key){var language=currentLang();return (COPY[language]&&COPY[language][key])||COPY.en[key]||key;};
  /* .login-links ની લીટી ગણવાનું માપ — ફોન્ટ, ભાષા અને પહોળાઈ બધું બ્રાઉઝર પોતે
     જાણે, એટલે અહીં અંધારામાં અંક નથી ગણતા: અમલ પહેલાં એક લીટી અજમાવી જુઓ. */
  window.aymFitLoginLinks=function(){
    try{
      var row=document.querySelector('#loginFormBlock .login-links');
      if(!row||row.offsetParent===null) return;
      row.classList.remove('is-one-line','is-one-line-compact');
      row.classList.add('is-one-line');
      if(row.scrollWidth>row.clientWidth+1){
        row.classList.add('is-one-line-compact');
        if(row.scrollWidth>row.clientWidth+1) row.classList.remove('is-one-line','is-one-line-compact');
      }
    }catch(e){}
  };
  function paintLoginCopy(language){
    var copy=COPY[language]||COPY.en;
    document.querySelectorAll('[data-aym-login-copy]').forEach(function(el){var value=copy[el.getAttribute('data-aym-login-copy')];if(value&&el.textContent!==value)el.textContent=value;});
    var select=document.getElementById('aymLoginLanguageSelect');if(select){select.value=language;if(select.getAttribute('aria-label')!==copy.language)select.setAttribute('aria-label',copy.language);}
    var mobile=document.getElementById('loginUsername'),pass=document.getElementById('loginPassword');
    var mob=copy.adminUsernamePlaceholder||'',pas=copy.adminPasswordPlaceholder||'';
    if(mobile&&mob&&mobile.placeholder!==mob)mobile.placeholder=mob;
    if(pass&&pas&&pass.placeholder!==pas)pass.placeholder=pas; /* one password box for both doors, written only on change */
    if(window.aymFitLoginLinks)window.aymFitLoginLinks();
  }
  window.aymRefreshLoginCopy=function(){paintLoginCopy(currentLang());};
  window.aymApplyLoginLanguage=function(language){
    if(!COPY[language])language='en';
    if(typeof window.aymSetLang==='function')window.aymSetLang(language);
    paintLoginCopy(language);
  };
  function appDownloadUrl(){
    try{
      var page=new URL(window.location.href);
      if(page.protocol==='https:' || page.protocol==='http:'){
        page.search='';page.hash='';page.searchParams.set('login','party');return page.href;
      }
    }catch(e){}
    return 'https://aym14.github.io/aym.modasa/?login=party';
  }
  function renderAppDownloadQr(){
    var link=document.getElementById('aymSettingsAppDownloadLink'),img=document.getElementById('aymSettingsAppDownloadQr'),save=document.getElementById('aymSettingsAppDownloadSave');
    var loginImg=document.getElementById('aymLoginPartyCommonQr'),loginSave=document.getElementById('aymLoginPartyQrDownload'),loginQrCard=document.querySelector('.ns-party-common-qr');
    if(!img&&!loginImg)return;
    if(loginSave&&!loginSave.dataset.bound){
      loginSave.dataset.bound='1';
      loginSave.addEventListener('click',function(){
        var url=loginSave.dataset.downloadUrl||'';
        if(!url)return;
        var a=document.createElement('a');
        a.href=url;a.download='AYM-Smart-Ledger-Party-App-QR.png';
        document.body.appendChild(a);a.click();a.remove();
      });
    }
    var url=appDownloadUrl();if(link)link.href=url;
    var alt=window.aymLoginCopy?window.aymLoginCopy('appQrAlt'):'QR code to open AYM Smart Ledger';
    if(img)img.alt=alt;if(loginImg)loginImg.alt=alt;
    if(typeof window.qrcode!=='function'){if(img)img.hidden=true;if(save)save.hidden=true;if(loginImg)loginImg.hidden=true;if(loginSave)loginSave.hidden=true;if(loginQrCard)loginQrCard.hidden=true;return;}
    try{
      var qr=window.qrcode(0,'M');qr.addData(url);qr.make();
      var dataUrl=qr.createDataURL(6,4);
      if(img){img.src=dataUrl;img.hidden=false;}
      if(save){save.href=dataUrl;save.hidden=false;}
      if(loginImg){loginImg.src=dataUrl;loginImg.hidden=false;}
      if(loginSave){loginSave.dataset.downloadUrl=dataUrl;loginSave.hidden=false;}
      if(loginQrCard)loginQrCard.hidden=false;
    }catch(e){if(img)img.hidden=true;if(save)save.hidden=true;if(loginImg)loginImg.hidden=true;if(loginSave)loginSave.hidden=true;if(loginQrCard)loginQrCard.hidden=true;}
  }
  function init(){
    paintLoginCopy(currentLang());
    if(window.aymFitLoginLinks)window.aymFitLoginLinks();
    renderAppDownloadQr();
    try{
      var requestedRole=new URL(window.location.href).searchParams.get('login');
      if(requestedRole==='admin'&&window.showAdminLoginForm)window.showAdminLoginForm();
      else if(window.showPartyLoginForm)window.showPartyLoginForm();
    }catch(e){if(window.showPartyLoginForm)window.showPartyLoginForm();}
  }
  var aymLoginLinksResize;
  window.addEventListener('resize',function(){clearTimeout(aymLoginLinksResize);aymLoginLinksResize=setTimeout(function(){if(window.aymFitLoginLinks)window.aymFitLoginLinks();},140);});
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){if(window.aymFitLoginLinks)window.aymFitLoginLinks();});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
