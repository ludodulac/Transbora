// Display names only. These choices do not establish eligibility or alter routing/fare estimates.
const regions='https://www.ter.sncf.com/';
export const railCardGroups=[
 ['SNCF · grandes lignes','https://www.sncf-connect.com/catalogue/cartes-et-abonnements',[
  'Carte Avantage Jeune','Carte Avantage Adulte','Carte Avantage Senior','Carte Liberté',
  'MAX JEUNE','MAX SENIOR','MAX ACTIF','MAX ACTIF+','Forfait Hebdo ou Mensuel SNCF']],
 ['Tarifs nationaux sur justificatif','https://www.sncf-connect.com/aide/des-tarifs-adaptes-a-chacun',[
  'Carte Familles nombreuses','Tarif militaire','Tarif Famille militaire','Carte mobilité inclusion (CMI)']],
 ['TER · Auvergne-Rhône-Alpes',regions+'auvergne-rhone-alpes/tarifs-cartes/cartes-reduction',[
  'Carte illico LIBERTÉ','Carte illico LIBERTÉ JEUNES','Carte illico SOLIDAIRE']],
 ['TER · Bourgogne-Franche-Comté',regions+'bourgogne-franche-comte/tarifs-cartes/cartes-reduction',[
  'Carte TRAIN Mobigo +','Carte TRAIN Mobigo solidaire']],
 ['TER · Bretagne',regions+'bretagne/tarifs-cartes/cartes-reduction-ter-sncf',[
  'BreizhGo Scolaire +','BreizhGo Solidaire']],
 ['TER · Centre-Val de Loire',regions+'centre-val-de-loire/tarifs-cartes/cartes-reduction',[
  'Carte Rémi Liberté','Carte Rémi Liberté Plus','Carte Rémi Liberté Jeune','Carte Rémi Liberté Senior']],
 ['TER · Grand Est',regions+'grand-est/tarifs-cartes/cartes-de-reduction',[
  'Carte Fluo','Carte Solidaire TER Grand Est']],
 ['TER · Hauts-de-France',regions+'hauts-de-france/tarifs-cartes/ma-carte-ter-hauts-de-france',[
  'Ma carte TER Hauts-de-France','Ma carte TER Hauts-de-France -26 ans']],
 ['TER · Normandie',regions+'normandie/tarifs-cartes/cartes-reduction-tempo',[
  'Carte Tempo Normandie & Paris','Carte Tempo Interrégionale',
  'Carte Tempo Interrégionale -26 ans']],
 ['TER · Nouvelle-Aquitaine',regions+'nouvelle-aquitaine/tarifs-cartes/cartes-reduction',[
  'Carte+ Nouvelle-Aquitaine','Carte Solidaire Nouvelle-Aquitaine']],
 ['TER · Occitanie',regions+'occitanie/lio-plus/toutes-les-formules/en-savoir-plus',[
  'liO +=0','liO +=−','liO SolidariO’','liO FréquenciO’','liO FréquenciO’ Jeunes']],
 ['TER · Pays de la Loire',regions+'pays-de-la-loire/tarifs-cartes/cartes-de-reduction',[
  'Carte Aléop -50 %','Carte Aléop mobi']],
 ['TER · Région Sud',regions+'sud-provence-alpes-cote-d-azur/tarifs-cartes/cartes-reduction',[
  'Carte ZOU! Malin','Carte ZOU! Solidaire','Carte ZOU! Solidaire +','Pass ZOU! Études']],
 ['Île-de-France Mobilités','https://www.iledefrance-mobilites.fr/titres-et-tarifs/liste',[
  'Navigo Liberté +','Navigo Semaine','Navigo Mois','Navigo Annuel',
  'Navigo imagine R','Navigo Solidarité','Navigo Senior','Navigo Améthyste']],
 ['Trenitalia','https://www.trenitalia.com/en/cartafreccia.html',['CartaFRECCIA','X-GO']],
 ['Eurostar','https://www.eurostar.com/fr-fr/abonnements/information',['Eurostar Frequent Pass','Eurostar Premium Pass']],
 ['Allemagne · Deutsche Bahn','https://www.bahn.de/angebot/bahncard/vergleich',['BahnCard 25','BahnCard 50','BahnCard 100']],
 ['Suisse · CFF','https://www.sbb.ch/fr/offres/tous-abonnements',['Demi-tarif CFF','Abonnement général CFF (AG)']],
 ['Corse · CFC','https://cf-corse.corsica/project/abonnement-scolaire/',['Abonnement scolaire CFC']],
 ['Pass ferroviaires','https://www.sncf-connect.com/aide/des-tarifs-adaptes-a-chacun',[
  'Interrail Pass','Eurail Pass']]
];
export const RAIL_CARD_LIMIT=240;
export function searchRailCards(value){
 const normalized=String(value).normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[−–]/g,'-').toLowerCase();
 const tokens=normalized.trim().split(/\s+/).filter(Boolean);
 return railCardGroups.map(([group,source,names])=>[group,source,names.filter(name=>{
  const haystack=(group+' '+name).normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[−–]/g,'-').toLowerCase();
  return tokens.every(token=>haystack.includes(token));
 })]).filter(([, ,names])=>names.length);
}
export function appendRailCard(current,name){
 if(current.split(/[;,\n]/).some(label=>label.trim().toLowerCase()===name.toLowerCase()))return current;
 return current.trim()?current+'; '+name:name;
}
