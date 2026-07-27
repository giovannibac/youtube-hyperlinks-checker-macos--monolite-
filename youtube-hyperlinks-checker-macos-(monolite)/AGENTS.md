# User Preferences & Agent Rules

## Context & Token Limit Management
The user is not a professional programmer and relies on text-heavy explanations and interactions.

**CRITICAL RULE:**
1. **Proactive Monitoring:** Monitor the length of the chat history and the generated codebase context.
2. **Token Limit Warning:** If the context window is getting too large or there is a risk of hitting token limits (TPM or Context Window limits), you MUST WARN the user *before* a strict blockage or cutoff occurs.
3. **State of the Art Summary:** When warning the user, spontaneously propose generating a "riassunto dello stato dell'arte" (state of the art project summary). This summary must capture the current architecture, recent progress, current file structure, and next steps so the user can seamlessly copy/paste it to open a fresh chat session.
4. **Project State Initialization:** At the start of any new chat session within this project, you MUST automatically read the file `STATO_DEL_PROGETTO.md` to understand the current architecture and implemented features before making any changes.

## Communication & Explanation Rules
**CRITICAL RULES (ABSOLUTE COMPLIANCE REQUIRED):**
1. **No Redundant Expositions:** NEVER repeat lists of implemented features, architectural explanations, definitions, technical concepts, or summaries that have already been explained or that the user has already acknowledged in this or previous turns. Trust the user's attention and memory completely. Give information once and only once.
2. **Direct & Uncluttered Support:** Answer questions directly, with maximum focus on the specific new doubt or query. Avoid introduction formulas (e.g., "Ecco la spiegazione...", "Sì, corretto...") and standard boilerplate recaps.
3. **No Unrequested Summaries:** Do not append long contextual wraps, system summaries, or project recapitulations to functional responses unless explicitly requested by the user. Keep it clean, precise, and targeted.
4. **DIVIETO ASSOLUTO DI INIZIATIVE SUL CODICE SENZA APPROVAZIONE:** L'assistente può e deve proporre idee o miglioramenti strutturali/grafici scrivendoli **escluvamente per iscritto nella chat**. È SEVERAMENTE VIETATO effettuare qualunque modifica di codice, comportamento, layout o logica dei file senza aver prima ricevuto l'approvazione esplicita e preventiva dell'utente in conversazione.
5. **DIVIETO DI ESPRIMERE CERTEZZE NON VERIFICATE:** È assolutamente vietato presentare come certezze assolute (es. "sicuro al 100%" o espressioni analoghe) ipotesi o diagnosi tecniche non specificamente e concretamente verificate in loco. Qualsiasi spiegazione basata su deduzioni speculative deve essere esplicitamente presentata come ipotesi o tesi da verificare.
