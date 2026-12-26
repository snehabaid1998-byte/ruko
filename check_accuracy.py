"""Measures how often Ruko understands an order. Uses Sarvam credits.
    python check_accuracy.py tune          typed sentences used while improving Ruko
    python check_accuracy.py fresh         typed sentences kept aside, for an honest score
    python check_accuracy.py fresh voice   the same sentences, spoken by Bulbul and heard by Saaras
A miss is "asked" when Ruko checks with the person, and "WRONG" when it carries on with a mistake."""
import base64
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import server
import voice

TODAY = date(2026, 12, 26)
S, A, U = "spend", "add_card", "unknown"
# language | sentence | intent | brand ("X/Y" means Ruko should ask) | amount | expiry
TUNE = [
    ("en", "Swiggy, 800 rupees", S, "Swiggy", 800, None),
    ("en", "I'm booking two movie tickets on BookMyShow for 640", S, "BookMyShow", 640, None),
    ("en", "I got a Nykaa gift card worth 1,250 rupees, it expires on 5 March 2027", A, "Nykaa", 1250, "2027-03-05"),
    ("en", "Order from Blinkit for 500 rupees", S, None, 500, None),
    ("en", "I want to buy headphones on Amazon", S, "Amazon", None, None),
    ("en", "Uber for 350, no sorry, 450 rupees", S, "Uber", 450, None),
    ("en", "What is the weather today", U, None, None, None),
    ("en", "I have an Amazon card with 2000 on it, valid till next month end", A, "Amazon", 2000, "2027-01-31"),
    ("hi", "स्विगी से साढ़े तीन सौ का खाना मंगा रही हूँ", S, "Swiggy", 350, None),
    ("hi", "Croma se pachees hazaar ka phone lena hai", S, "Croma", 25000, None),
    ("hi", "मेरे पास मिंत्रा का सवा दो सौ रुपये का गिफ्ट कार्ड है", A, "Myntra", 225, None),
    ("hi", "Zomato pe dhai hazaar ka order", S, "Zomato", 2500, None),
    ("hi", "Myntra ya Flipkart se pandrah sau ka kurta", S, "Myntra/Flipkart", 1500, None),
    ("hi", "बिग बास्केट से पौने नौ सौ की सब्ज़ी", S, "BigBasket", 875, None),
    ("hi", "फ्लिपकार्ट से उनतीस सौ निन्यानवे का जूता", S, "Flipkart", 2999, None),
    ("ta", "ஸ்விக்கியில் அறுநூற்று ஐம்பது ரூபாய்க்கு ஆர்டர் பண்றேன்", S, "Swiggy", 650, None),
    ("ta", "என்னிடம் அமேசான் பரிசு அட்டை ஆயிரம் ரூபாய் இருக்கு", A, "Amazon", 1000, None),
    ("te", "జొమాటోలో ఏడు వందల యాభై రూపాయల ఆర్డర్", S, "Zomato", 750, None),
    ("bn", "ফ্লিপকার্ট থেকে দেড় হাজার টাকার জামা কিনছি", S, "Flipkart", 1500, None),
    ("bn", "উবারে আড়াইশো টাকা লাগবে", S, "Uber", 250, None),
    ("mr", "मिंत्रावरून अडीच हजारांचे कपडे घेते आहे", S, "Myntra", 2500, None),
    ("gu", "ઝોમેટો પર સાડા ચારસો રૂપિયાનો ઓર્ડર", S, "Zomato", 450, None),
    ("kn", "ಅಮೆಜಾನ್‌ನಲ್ಲಿ ಎರಡು ಸಾವಿರದ ಮುನ್ನೂರು ರೂಪಾಯಿ ಖರ್ಚು ಮಾಡ್ತಿದ್ದೀನಿ", S, "Amazon", 2300, None),
    ("ml", "സ്വിഗ്ഗിയിൽ നിന്ന് അഞ്ഞൂറ്റി അമ്പത് രൂപയുടെ ഭക്ഷണം", S, "Swiggy", 550, None),
    ("pa", "ਮੇਰੇ ਕੋਲ ਨਾਇਕਾ ਦਾ ਡੇਢ ਸੌ ਰੁਪਏ ਦਾ ਗਿਫਟ ਕਾਰਡ ਹੈ", A, "Nykaa", 150, None),
    ("od", "ଫ୍ଲିପକାର୍ଟରୁ ନଅ ଶହ ଟଙ୍କାର ଜିନିଷ କିଣୁଛି", S, "Flipkart", 900, None),
]
FRESH = [
    ("en", "Paying 1,199 on Myntra for a dress", S, "Myntra", 1199, None),
    ("en", "My aunt gave me a Croma voucher for five thousand, use before 14 February 2027", A, "Croma", 5000, "2027-02-14"),
    ("en", "Get me an Ola for 300 rupees", S, None, 300, None),
    ("en", "Groceries from BigBasket", S, "BigBasket", None, None),
    ("en", "Zomato 600, wait, make it 750", S, "Zomato", 750, None),
    ("en", "Tell me a joke", U, None, None, None),
    ("en", "Uber or BookMyShow, 400 rupees", S, "Uber/BookMyShow", 400, None),
    ("en", "I have 500 left on my Zomato card and it expires tomorrow", A, "Zomato", 500, "2026-12-27"),
    ("hi", "ज़ोमैटो पर साढ़े छह सौ का ऑर्डर है", S, "Zomato", 650, None),
    ("hi", "Amazon se paune do hazaar ka mixer", S, "Amazon", 1750, None),
    ("hi", "नायका से सवा पाँच सौ की लिपस्टिक", S, "Nykaa", 525, None),
    ("hi", "Mere paas Swiggy ka teen sau pachaas ka card hai", A, "Swiggy", 350, None),
    ("hi", "उबर में एक सौ अस्सी रुपये लगेंगे", S, "Uber", 180, None),
    ("hi", "Croma se saade baarah hazaar ka TV", S, "Croma", 12500, None),
    ("hi", "बुक माय शो पर नौ सौ उनहत्तर के टिकट", S, "BookMyShow", 969, None),
    ("ta", "ஜொமேட்டோவில் முன்னூற்று எழுபது ரூபாய்", S, "Zomato", 370, None),
    ("ta", "மிந்த்ராவில் இரண்டாயிரத்து ஐநூறு ரூபாய்க்கு சேலை வாங்குறேன்", S, "Myntra", 2500, None),
    ("te", "నా దగ్గర ఫ్లిప్‌కార్ట్ గిఫ్ట్ కార్డ్ పన్నెండు వందల రూపాయలు ఉంది", A, "Flipkart", 1200, None),
    ("bn", "সুইগি থেকে সাড়ে চারশো টাকার খাবার", S, "Swiggy", 450, None),
    ("mr", "स्विगीवरून साडेआठशे रुपयांचे जेवण", S, "Swiggy", 850, None),
    ("gu", "એમેઝોન પરથી દોઢ હજાર રૂપિયાની ઘડિયાળ", S, "Amazon", 1500, None),
    ("kn", "ಸ್ವಿಗ್ಗಿಯಲ್ಲಿ ನಾನೂರ ಐವತ್ತು ರೂಪಾಯಿ ಊಟ", S, "Swiggy", 450, None),
    ("ml", "എന്റെ കയ്യിൽ മിന്ത്രയുടെ എഴുന്നൂറ് രൂപയുടെ ഗിഫ്റ്റ് കാർഡ് ഉണ്ട്", A, "Myntra", 700, None),
    ("pa", "ਜ਼ੋਮੈਟੋ ਤੋਂ ਢਾਈ ਸੌ ਰੁਪਏ ਦਾ ਖਾਣਾ", S, "Zomato", 250, None),
    ("od", "ସ୍ୱିଗିରୁ ସାଢ଼େ ତିନି ଶହ ଟଙ୍କାର ଖାଇବା", S, "Swiggy", 350, None),
]
FRESH += [      # added after noisy recordings showed two kinds of mistake
    ("en", "There is 700 left on my Uber card, it runs out on 20 January 2027", A, "Uber", 700, "2027-01-20"),
    ("en", "Should I use Croma or Amazon for a 9000 rupee fridge", S, "Croma/Amazon", 9000, None),
    ("hi", "Nykaa ya Myntra se saat sau ka perfume", S, "Nykaa/Myntra", 700, None),
    ("hi", "मेरे बिग बास्केट कार्ड में नब्बे रुपये बचे हैं", A, "BigBasket", 90, None),
    ("ta", "என் ஊபர் கார்டுல இருநூறு ரூபாய் மிச்சம் இருக்கு", A, "Uber", 200, None),
    ("te", "అమెజాన్‌లో పదిహేను వందల రూపాయల బూట్లు కొంటున్నాను", S, "Amazon", 1500, None),
]


def spoken(lang, text):
    r = voice.client().text_to_speech.convert(text=text, language_code=f"{lang}-IN", model=voice.STANDARD_VOICE, speaker=voice.SPEAKERS[lang],
                                              output_audio_codec="wav", speech_sample_rate=16000, request_options={"max_retries": 5})
    return base64.b64decode(r.audios[0])


def judge(case, by_voice):
    lang, text, intent, brand, amount, expiry = case
    if by_voice:
        text = voice.listen(spoken(lang, text), server.BRANDS)[0]
    d = server.make_sense(text, TODAY)
    if brand and "/" in brand:
        good = set(d["choices"]) >= set(brand.split("/")) and d["amount"] == amount
        return "right" if good else "WRONG", text, d
    want = {"intent": intent, "brand": brand, "amount": amount, "expiry": expiry}
    # When there is nothing to act on, the page asks again whatever the other fields say.
    wrong = [] if intent == U and d["intent"] == U else [k for k in want if d[k] != want[k]]
    if wrong:
        # Asking about a shop we don't know, or for an amount we missed, is a check and not a mistake.
        asked = all((k == "brand" and (d["choices"] or not d["brand"])) or (k == "amount" and (d["amounts"] or not d["amount"])) for k in wrong)
        return "asked" if asked else "WRONG", text, d
    return ("asked" if d["choices"] or d["amounts"] else "right"), text, d


if __name__ == "__main__":
    cases, by_voice = (FRESH if "fresh" in sys.argv else TUNE), "voice" in sys.argv
    count = {"right": 0, "asked": 0, "WRONG": 0}
    with ThreadPoolExecutor(len(cases)) as pool:
        for case, (result, heard, d) in zip(cases, pool.map(lambda i: time.sleep(i * 1.3) or judge(cases[i], by_voice), range(len(cases)))    # stays under the rate limit
                                          ):
            count[result] += 1
            if result != "right":
                print(result, "|", case[0], "|", case[1], "| heard:" if by_voice else "", heard if by_voice else "", "| wanted", case[2:], "| got", d)
    print(f"{'Spoken' if by_voice else 'Typed'}: {count['right']} right, {count['asked']} asked, {count['WRONG']} wrong, of {len(cases)}")
