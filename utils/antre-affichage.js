/**
 * Ce que le bot montre des événements du site : la liste des événements à venir (gardée une minute, elle sert aussi aux listes de
 * choix), les noms des types d'événement, et les fiches (liste et détail avec les tables et le nombre de joueurs).
 * Partagé par /antre et /event.
 */
const { EmbedBuilder } = require('discord.js')
const antre = require('./antre.js')

const COULEUR = 0xe0953a // l'orange du site

// --- Données ----------------------------------------------------------------------------------------------------------------

let cacheEvenements = { date: 0, liste: [] }
/** Les événements à venir (50 au plus), avec leurs tables. Relus au plus une fois par minute. */
async function evenementsAVenir () {
  if (Date.now() - cacheEvenements.date > 60_000) {
    const r = await antre.get('/bot/evenements')
    cacheEvenements = { date: Date.now(), liste: r.evenements.filter((e) => !e.termine) }
  }
  return cacheEvenements.liste
}
/** Oublie la liste gardée (après la création d'un événement : il doit apparaître tout de suite). */
const oublierEvenements = () => {
  cacheEvenements = { date: 0, liste: [] }
}

/** Les libellés des types d'événement (« nocturne » → « Nocturne »), lus sur le site et gardés dix minutes. */
function creerLibellesTypes (client, maintenant = () => Date.now()) {
  let cache = { date: 0, valeur: {}, types: [] }
  return async function libellesTypes () {
    if (maintenant() - cache.date > 600_000) {
      try {
        const meta = await client.get('/meta')
        const valeur = {}
        const types = []
        for (const categorie of meta.categories ?? []) {
          for (const t of categorie.types ?? []) {
            valeur[t.cle] = t.libelle
            types.push({ cle: t.cle, libelle: t.libelle, categorie: categorie.libelle })
          }
        }
        cache = { date: maintenant(), valeur, types }
      } catch {
        // Sans les libellés, un événement n'indique simplement pas son type
      }
    }
    return cache
  }
}
const libellesTypes = creerLibellesTypes(antre)

// --- Noms courts (listes de choix) ----------------------------------------------------------------------------------------------

const nomEvenement = (e) => antre.couper(`${antre.dateEvenement(e.debut)} — ${e.titre}`, 100)
const nomTable = (t) => antre.couper(`${t.titre || t.jeu}${t.titre ? ` (${t.jeu})` : ''} — ${t.mj}${t.cloturee ? ' · inscriptions closes' : ''}`, 100)

const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`
/** Les catégories d'événements du site qui proposent des tables (les autres : rien à dire des tables dans les listes). */
const CATEGORIES_A_TABLES = new Set(['jdr', 'jds'])

// --- Fiches ---------------------------------------------------------------------------------------------------------------------

/** « ven. 9 oct. à 20h00 → 6h00 » (ou « → sam. 10 oct. à 6h00 » si l'événement dépasse la nuit). */
function plage (debut, fin) {
  if (!fin) return antre.dateEvenement(debut)
  // Une fin à minuit n'est pas annoncée, comme sur le site : « lun. 28 déc. à partir de 20h »
  if (fin.slice(11, 16) === '00:00') return antre.dateEvenement(debut).replace(/ à (\d+h)(\d+)$/, (_, h, m) => ` à partir de ${h}${m === '00' ? '' : m}`)
  const memeJour = debut.slice(0, 10) === fin.slice(0, 10)
  const [h, m] = fin.slice(11, 16).split(':')
  return `${antre.dateEvenement(debut)} → ${memeJour ? `${Number(h)}h${m}` : antre.dateEvenement(fin)}`
}

/** « 5 / 16 inscrits » (avec une limite de places) ou « 5 inscrits ». */
const libelleInscrits = (nb, placesMax) => (placesMax ? `${nb} / ${placesMax} inscrit${nb > 1 ? 's' : ''}` : pluriel(nb, 'inscrit'))
/** Événement sur inscription dont la limite de places est atteinte. */
const estComplet = (participation, placesMax, nbInscrits) => participation === 'inscription' && Boolean(placesMax) && nbInscrits >= placesMax

/**
 * Une ligne sur la façon de participer : « Accès libre » (rien à faire), « 5 / 16 inscrits » (événement sur inscription, avec « complet » quand la
 * limite est atteinte), ou « 2 tables · 5 intéressés » (on dit quelle table intéresse). Rien (chaîne vide) pour un événement qui n'a pas de tables par
 * nature. Un site plus ancien, qui n'envoie pas `participation`, garde l'affichage des tables.
 */
function resumeTables (e) {
  const tables = e.tables ?? []
  if (e.participation === 'libre') return 'Accès libre : venez simplement'
  if (e.participation === 'inscription') {
    const inscrits = e.nbInteresses ?? 0
    return [libelleInscrits(inscrits, e.placesMax), estComplet(e.participation, e.placesMax, inscrits) ? 'complet' : '', tables.length ? pluriel(tables.length, 'table') : ''].filter(Boolean).join(' · ')
  }
  // Un événement qui propose des tables (jeux de rôle, jeux de société) sans table pour l'instant affiche « 0 table · 0 intéressé » : rien qui
  // laisse croire qu'on ne peut pas encore s'inscrire. Les autres (échecs, autres associations) n'ont pas de tables : pas de ligne du tout.
  if (!tables.length) return CATEGORIES_A_TABLES.has(e.categorie) ? `${pluriel(0, 'table')} · ${pluriel(e.nbInteresses ?? 0, 'intéressé')}` : ''
  return `${pluriel(tables.length, 'table')} · ${pluriel(e.nbInteresses, 'intéressé')}`
}

/** La liste des prochains événements (embed). */
function embedListe (liste, { titre = '📅 Prochains événements', limite = 8 } = {}) {
  const embed = new EmbedBuilder().setColor(COULEUR).setTitle(titre).setURL(antre.urlSite('/evenements'))
  for (const e of liste.slice(0, limite)) {
    embed.addFields({
      name: antre.couper(antre.neutraliser(`${antre.dateEvenement(e.debut)} — ${e.titre}`), 256),
      value: antre.couper([e.lieu ? antre.neutraliser(e.lieu) : '', resumeTables(e), `[Voir sur le site](${antre.urlSite(`/evenements/${e.id}`)})`].filter(Boolean).join('\n'), 1024)
    })
  }
  if (liste.length > limite) embed.setDescription(`Et ${pluriel(liste.length - limite, 'autre')} sur le [site](${antre.urlSite('/evenements')}).`)
  // Le rappel ne vaut que pour les événements où l'on dit quelle table intéresse
  if (liste.slice(0, limite).some((e) => (e.participation ?? 'tables') === 'tables' && CATEGORIES_A_TABLES.has(e.categorie))) {
    embed.setFooter({ text: "Dire sur le site quelle table vous intéresse n'est pas une réservation : la répartition se fait sur place." })
  }
  return embed
}

/** Une table en deux lignes : jeu et MJ, puis le nombre de joueurs intéressés pour le nombre de places. */
function ligneTable (t) {
  const joueurs = `${t.nbInteresses ?? t.interesses ?? 0}/${t.placesMax ?? t.joueursMax} joueurs`
  const etat = t.cloturee ? ' · inscriptions closes' : t.tresDemandee ? ' · très demandée' : ''
  const campagne = t.campagne ? ` · campagne **${antre.neutraliser(t.campagne.titre)}**` : ''
  const mj = t.mj?.pseudo ?? t.mj
  return {
    name: antre.couper(antre.neutraliser(`🎲 ${t.titre || t.jeu}${t.titre ? ` (${t.jeu})` : ''}`), 256),
    value: antre.couper(`MJ : ${antre.neutraliser(mj ?? '?')}${t.reserviste ? ' (réserve)' : ''}\n${joueurs}${etat}${campagne}`, 1024)
  }
}

/** Le détail d'un événement du site (réponse de GET /evenements/:id) : dates, lieu, tables et nombre de joueurs. */
function embedEvenement (e, libelles = {}) {
  const entete = [libelles[e.type], e.lieu ? `📍 ${antre.neutraliser(e.lieu)}` : ''].filter(Boolean).join(' · ')
  const embed = new EmbedBuilder()
    .setColor(COULEUR)
    .setTitle(antre.couper(antre.neutraliser(e.titre), 256))
    .setURL(antre.urlSite(`/evenements/${e.id}`))
    .setDescription(
      antre.couper(
        [`🗓 ${plage(e.debut, e.fin)}`, entete, e.resume ? antre.neutraliser(e.resume) : ''].filter(Boolean).join('\n') + (e.termine ? '\n\n*Cet événement est terminé.*' : ''),
        4000
      )
    )
  const tables = e.tables ?? []
  for (const t of tables.slice(0, 20)) embed.addFields(ligneTable(t))
  if (tables.length > 20) embed.addFields({ name: '…', value: `${pluriel(tables.length - 20, 'autre table')} sur le site.` })
  const pasDeTable = e.nbInscritsTotal - tables.reduce((somme, t) => somme + (t.nbInteresses ?? 0), 0)
  const bilan = []
  if (e.participation === 'libre') {
    bilan.push("accès libre : pas d'inscription, venez simplement")
  } else if (e.participation === 'inscription') {
    // On s'inscrit à l'événement (pas à une table) : les inscrits et les places restantes
    const inscrits = e.nbInscritsTotal ?? 0
    bilan.push(libelleInscrits(inscrits, e.placesMax))
    if (estComplet(e.participation, e.placesMax, inscrits)) bilan.push('complet')
    else if (e.placesMax) bilan.push(`${pluriel(e.placesMax - inscrits, 'place restante', 'places restantes')}`)
  } else {
    if (e.nbInscritsTotal !== undefined) bilan.push(`${pluriel(e.nbInscritsTotal, 'personne inscrite', 'personnes inscrites')}`)
    if (tables.length && pasDeTable > 0) bilan.push(`dont ${pasDeTable} sans table choisie`)
    if (!tables.length && !e.avecTables) bilan.push('pas de table : venez simplement')
  }
  if (e.heureRepartition) bilan.push(`répartition à ${e.heureRepartition.replace(':', 'h')}`)
  const liens = [`[Page de l'événement](${antre.urlSite(`/evenements/${e.id}`)})`]
  if (e.discussionId) liens.push(`[Discussion du forum](${antre.urlSite(`/forum/sujet/${e.discussionId}`)})`)
  embed.addFields({ name: 'En résumé', value: `${bilan.join(' · ') || '—'}\n${liens.join(' · ')}` })
  if ((e.participation ?? 'tables') === 'tables' && tables.length) embed.setFooter({ text: "Un intérêt pour une table n'est pas une réservation : la répartition se fait sur place." })
  if (e.affiche) embed.setImage(antre.urlSite(e.affiche))
  return embed
}

module.exports = { COULEUR, evenementsAVenir, oublierEvenements, creerLibellesTypes, libellesTypes, nomEvenement, nomTable, plage, embedListe, embedEvenement }
