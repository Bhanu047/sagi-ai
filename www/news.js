'use strict';
// The welcome on the first day, and what is new after an update. Newest version first. Short, simple sentences.
const News = (() => {
  const LIST = [
    [246, ['New look: the control room. Sagi\'s core in the middle, your day and "Needs your Yes" on the left, what Sagi did, the local AI and your email on the right, and all tools in the dock', 'Look: Night or Day, four colors, grid, stars or plain, calm or still motion, and which panels show', '"Undo that" takes back a file Sagi moved, renamed or made, or a reminder she set. She asks first', '"Maximize Chrome", "Put Word on the left", "Move Chrome to the other screen", "Switch to Spotify"', 'Ctrl + Alt + Space starts Talk from any program (Windows)', 'Sagi Pilot sees what is in an open menu', 'New: Sagi for Linux Mint and Ubuntu. In the Terminal: curl -fsSL https://raw.githubusercontent.com/Bhanu047/sagi-ai/main/install-linux.sh | bash', 'New: app lock. In Settings, More settings, set a PIN. Sagi asks for it when she opens, and locks herself when you are away', 'Forgot the PIN? The recovery code you wrote down opens her', 'Say "Lock Sagi" to lock her at once', 'Setup and Update work even when GitHub is busy']],
    [245, ['New: easy setup files. Windows: Sagi-Setup.exe. Mac: Install Sagi.app. They also put in the AI engine', '"What emails did I get?" shows the real list. Then "Read number 2", "Who sent number 1", "Reply to number 3 saying I will come"', 'Sagi never makes up an email address: she asks you for it', '"Uh", "um" and "like 6 30" are understood when you speak', 'Pictures are real and fit what you asked. For design ideas Sagi gives Dribbble, Behance and Pinterest', '"You decide" means Sagi decides, and she never corrects how a name was heard']],
    [244, ['Typing mistakes are understood: "remaind me tmrw at 9", "opne crome", "wats on my calander"', '"Undo" always brings back what you just removed, and nothing else goes away', '"Remind me tomorrow at 9": Sagi asks what about, and your next words are the answer', '"Delete my list" keeps your reminders', '"Time in Australia", "days between Jan 1 and March 15", "5 feet 8 inches in cm", "10 lakh in million"']],
    [243, ['"Check my email every weekday at 6 pm" and other daily jobs are saved exactly, and you only say Yes', 'Sagi asks back less: she looks up by herself what she can find out', 'A typed "yes" is never lost any more because a window opened late', '"What do I need to buy?", "What alarms do I have?" and "When is my next meeting?" show only that']],
    [242, ['Follow-up sentences: "Make it 10", "Cancel it", "and eggs too", "and in London?", "plus 10". Sagi knows what you mean', '"In their time" and "in Australia and UK": every meeting in the clock of the other side', '"What is new?" and "What can you do?" are answered properly again', '172 everyday sentences are now tested before every version', 'More exact answers: "half of 90", "20 percent off 80", "how many days since July 4", "what week is it"', '"Close Chrome", "Minimize Word" and "How much space is left?"', 'When Sagi cannot do something, she says so at once and shows you where to do it']],
    [241, ['The version numbers start fresh: this one is 1.10']],
    [240, ['Interview and meeting times are exact in every time zone: "When are my interviews, in IST?" The AI no longer works out times', 'Interviews that are called "Initial Call" or "Screening" are found too, and one that is saved twice counts once', '"What is 8 AM EST in IST?" is answered at once', 'Birthdays: "Mom\'s birthday is on March 5". Sagi reminds you every year', 'Exact answers at once: "5 miles in km", "100 dollars in rupees", "time difference between India and New York", "flip a coin", "battery level"', '"What do I have tomorrow?" and "Am I free on Friday?" come straight from your calendar', 'The translator is more careful, and shows what the other person heard', '"Remove milk from my list" takes out only the milk']],
    [239, ['Remove spending: "Remove the 40 dollars for food", "Clear my spending", or press Remove. "Undo" brings it back', 'When something failed, Sagi says so']],
    [238, ['"Learn my voice" starts by itself now, and Sagi asks the four questions out loud']],
    [237, ['Smart home, for later: say "Connect my smart home". Then "Turn off all lights" or "Set the AC to 72". It needs the free Home Assistant']],
    [236, ['Computers with 8 GB of memory get a smaller AI that fits', 'Bills and important dates: "My rent is 1,450 dollars on the 1st", "My passport ends in March 2027". Sagi warns you in time', 'Spending: "I spent 40 dollars on food", "How much did I spend this month?"', 'Sagi hears short Telugu and Kannada sentences better', 'Live translator for two people: "Translate between English and Spanish", then just talk', 'Sagi speaks up by herself: "Tell me when Raj emails me", "Tell me about important emails", "Warn me 15 minutes before meetings"', 'Say "Learn my voice". After that, email, files and your calendar open by voice only for you', 'Messages and calls: "Mom\'s number is ...", then "Text Mom that I am late" or "Call Mom". You press Send']],
    [235, ['Morning call: say "Call me every morning at 8". Sagi speaks first, with the weather, your calendar, reminders and email']],
    [234, ['Pictures are really shown, also on the Talk screen, where they were hidden before', 'Sagi no longer says that something is done when it is not', 'One misheard word does not change the language', 'Shorter waits when you talk']],
    [233, ['"What is the weather?" is answered in about a second', '"Open Notepad" and "Open YouTube" happen at once, without a question', 'Sagi writes your email for you, also when no email account is connected']],
    [232, ['Sagi answers sooner when you talk: she understands you while you pause', 'Say "Open the first picture" to see it big. Then "next", "save it" or "close it"', 'Ask "Why are you slow?" to see every step, from your words to my voice']],
    [231, ['Paste a YouTube link and ask "What is this video about?"', 'Say "Show me pictures of the Taj Mahal", and then "Save the second one"']],
    [230, ['The screen and the computer by voice: "Set brightness to 60", "Take a screenshot", "Shut down the computer"', 'Say "Movie mode", "Work mode" or "Study mode". Make your own: "When I say party mode, set the volume to 80 and play dance music"', 'Sagi types for you: "Type hello in Notepad", "Press Enter"', 'Opens pages of the settings, like "Open Bluetooth settings"']],
    [229, ['Answers start much sooner, above all when you talk or change the language', 'Say "What do you remember about me?" or "Forget that ...". It is no longer in Settings', 'Ask "Why are you slow?" and Sagi shows how long each step took']],
    [228, ['Reminders that come again: "Remind me every day at 8 to take my vitamins"', 'Timers with minutes and seconds are exact now', 'Alarms on a day, like "Set an alarm for Monday at 8"', 'Dates like 12/28, "tomorrow night" and "3 days before January 15"']],
    [227, ['Alarms: say "Set an alarm for 7" or "Wake me up at 6"', 'Say "Cancel the timer" or "Cancel the dentist reminder", and Sagi does it', 'Reminders understand "quarter past 5", "in 1 hour 30 minutes" and "next week"', 'The exact time, date and sums, at once. Also "What time is it in India?"', 'Sagi listens and speaks in Marathi, Bengali and Punjabi']],
    [226, ['When you ask for Kannada, Sagi also listens in Kannada', 'Much better listening for Hindi and Tamil']],
    [225, ['Sagi speaks Tamil, Kannada, Malayalam, Marathi, Bengali and Punjabi', 'Voices for German, French, Spanish, Portuguese, Dutch, Polish and more', 'Say "speak in Kannada", and Sagi stays in Kannada. Say "speak slower" when she is too fast']],
    [224, ['The whole welcome is visible, from the first petal to your name']],
    [223, ['The welcome plays to the end before Sagi opens', 'Switch between Hindi and Telugu while you talk', 'Better with Urdu, Ukrainian, Marathi and Japanese', 'Sagi fits in a small window']],
    [222, ['A welcome screen while Sagi starts', 'One short word does not change the language you speak', 'Poems and stories are read aloud']],
    [221, ['Sagi remembers which language is yours, and one wrong guess does not change it', 'No English copy after a Telugu answer']],
    [220, ['You type, Sagi writes. You talk, Sagi talks. Press Listen to hear a written answer', 'Better listening and voices now come by themselves']],
    [219, ['A welcome when you open Sagi for the first time, and this list after each update', 'Ask "What is new?" at any time']],
    [218, ['Sagi waits when you stop in the middle of a sentence', 'Say "show it on the screen" to see the last answer']],
    [217, ['The window beside the talk screen comes only for real tasks and needs no buttons', 'More natural Telugu, Hindi and Tamil with a second AI']],
    [216, ['Say "Sagi" or "stop" to stop a long answer', 'Timers, also with seconds', 'Volume, lock and next song work at once']],
    [215, ['Sagi hears Telugu much better']],
    [214, ['Sagi keeps to the language you speak', 'Shorter settings']],
    [212, ['Sagi reads websites by herself', 'Code with colors, Copy, Save and Run']],
    [211, ['Speak any language, Sagi finds out which one it is', '"Set a reminder in one minute" makes a real reminder']]
  ];
  const upTo = () => More.release() || LIST[0][0], since = v => LIST.filter(([n]) => n > v && n <= upTo());
  const all = l => l.flatMap(([, t]) => t);
  // The answer to "What is new?"
  function words() { const l = LIST.filter(([n]) => n <= upTo()).slice(0, 3); return 'I am version ' + More.mine() + '. This is new:\n\n' + all(l).slice(0, 6).map(t => '- ' + t).join('\n'); }
  // The answer to "What can you do?"
  const can = () => 'This is what I can do. Just say it, in any language:\n\n' + ['**Your day:** "Good morning Sagi", "When are my interviews, in IST?", "Call me every morning at 8"', '**Reminders:** "Remind me every day at 8 to take my vitamins", alarms, timers, shopping list, birthdays', '**Money:** "My rent is 1,450 dollars on the 1st", "I spent 40 dollars on food", "100 dollars in rupees"', '**Email and messages:** read, write and send with your Yes, "Text Mom that I am late"', '**Computer:** open and close programs, volume, brightness, screenshots, find and read files', '**Languages:** "Translate between English and Telugu" for two people', '**Music and pictures:** "Play Telugu songs", "Show me pictures of tigers"', '**Questions:** weather, news, sums, time zones, writing help, job search and practice interviews', '**Private:** "Learn my voice", so that only you open email and files by voice'].map(x => '- ' + x).join('\n') + '\n\nI ask you before I send or delete anything.';
  function show(title, body, go, done) { const d = $('hi'); $('hiT').textContent = title; $('hiB').replaceChildren(...body); const b = $('hiGo'); b.textContent = go; b.onclick = () => { if (done() !== false) d.close(); }; d.showModal(); b.focus(); }
  const rows = l => { const u = el('ul'); for (const t of l) { const i = el('li'); i.append(icon('tick'), el('span', '', t)); u.append(i); } return u; };
  function first() {
    const field = (label, ph, max) => { const l = el('label', 'f', label), i = el('input'); i.placeholder = ph; i.maxLength = max; i.autocomplete = 'off'; l.append(i); return [l, i]; }, [nl, n] = field('What should I call you?', 'Your name', 60), [tl, t] = field('Which town do you live in? For the weather', 'Like Dallas, Texas', 80);
    const form = el('form'); form.onsubmit = e => { e.preventDefault(); $('hiGo').click(); }; form.append(nl, tl);
    show('Hello, I am Sagi', [el('p', '', 'Your own assistant, on your own computer. What you say and write stays here. Better listening for your accent comes by itself in the background, about 700 MB.'), form, rows(['Press Talk and speak, in any language', 'Say "Remind me at 5 to call Mom" or "Write an email to Asha"', 'Before I send or delete something, I ask you. Just say yes'])], 'Start', () => {
      if (n.value.trim()) set.name = n.value.trim(); if (t.value.trim()) set.town = t.value.trim(); set.hi = true; set.news = upTo(); saveSet(); $('town').value = set.town || ''; draw(); });
    n.focus();
  }
  // A window that opens while the owner already types would take the keyboard away: a typed "yes" went nowhere.
  const busy = () => !!(job || Act.asking || $('box').value.trim() || cur?.m?.length && Date.now() - cur.t < 9e4);
  function begin() {
    if (!More.mine()) return; const old = chats().length > 0 || !!set.name;
    if (!set.hi && !old) return busy() ? void setTimeout(begin, 8000) : first(); if (!set.hi) { set.hi = true; set.news ??= upTo() - 4; saveSet(); }
    const l = since(set.news || upTo()); if (!l.length || conv || document.querySelector('dialog[open]')) return; set.news = upTo(); saveSet();
    if (busy()) return toast('Sagi is now version ' + More.mine() + '. Ask "What is new?" to see it.');
    show('New in Sagi ' + More.mine(), [rows(all(l).slice(0, 6))], 'Good', () => {});
  }
  return { begin, words, can, LIST };
})();
