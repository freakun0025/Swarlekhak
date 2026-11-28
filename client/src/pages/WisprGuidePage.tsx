export default function WisprGuidePage() {
  return (
    <section className="narrow">
      <h1>Dictating with Wispr Flow</h1>
      <p className="lead">
        SwarLekhak is designed for <strong>Wispr Flow</strong>, a voice dictation app that types what you say into whatever
        text box is focused. SwarLekhak does not connect to Wispr Flow directly — you simply dictate into SwarLekhak’s answer box.
      </p>

      <div className="card">
        <h2>1. Install and set up Wispr Flow</h2>
        <ol>
          <li>Download Wispr Flow from <a href="https://wisprflow.ai" target="_blank" rel="noreferrer">wisprflow.ai</a> (available for Mac, Windows, iPhone and Android) and sign in. Wispr Flow does not run on Linux, Chromebooks or iPad — on those devices use the browser fallback described below.</li>
          <li>Allow microphone access (and the accessibility permission it asks for, so it can type into other apps).</li>
          <li>Choose the language(s) you speak in Wispr Flow’s settings. Wispr Flow says it supports over 100 languages and can detect which one you are speaking, so mixing languages (for example Hindi and English) is possible. Check its settings for the current list.</li>
          <li>Learn your dictation shortcut (shown in the Wispr Flow app). You hold or press it to speak.</li>
        </ol>
      </div>

      <div className="card">
        <h2>2. Dictate an answer</h2>
        <ol>
          <li>In an examination, the answer box is focused automatically. You can also press <kbd>Alt+W</kbd> or click it.</li>
          <li>Press your Wispr Flow shortcut, speak your answer, and release. The text appears in the answer box.</li>
          <li>SwarLekhak reads back what was added (“You said: …”). Say or press <kbd>Alt+A</kbd> to hear the whole answer.</li>
          <li>To fix a mistake, press <kbd>Alt+L</kbd> (“Change the last sentence”). The last sentence is selected; dictate again with Wispr Flow and it replaces the selection.</li>
          <li>When it is right, press <kbd>Alt+C</kbd> or say “Confirm answer”. You will hear the time it was saved.</li>
        </ol>
      </div>

      <div className="card">
        <h2>3. Give commands with Wispr Flow</h2>
        <p>
          Press <kbd>Alt+K</kbd> to move to the <strong>Voice command</strong> box, then dictate a command such as “Next question”,
          “Repeat question” or “Submit examination”. The command runs as soon as the text arrives. Press <kbd>Alt+W</kbd> to return to your answer.
        </p>
      </div>

      <div className="card">
        <h2>Exam integrity</h2>
        <ul>
          <li>Exam Mode never uses AI to write, improve, rewrite or suggest answers. Your text is saved exactly as it appears in the box, with a timestamped revision history the examiner can see.</li>
          <li>The answer box turns off browser spell-check and autocorrect so nothing changes your words silently.</li>
          <li>Wispr Flow itself can tidy up dictation (for example punctuation and removing filler words) and has optional AI features. Before an exam, review Wispr Flow’s settings and turn off any feature your exam rules do not allow.</li>
        </ul>
      </div>

      <div className="card">
        <h2>No Wispr Flow? Use the browser fallback</h2>
        <p>
          The “Browser dictation (fallback)” button uses your browser’s built-in speech recognition (best in Chrome or Edge). It is
          <strong> not</strong> Wispr Flow. When the browser is unsure what it heard, SwarLekhak asks you to confirm or repeat instead of guessing.
          Language support depends on your browser.
        </p>
      </div>
    </section>
  );
}
