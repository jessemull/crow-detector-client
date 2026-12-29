/// <reference types="cypress" />

describe('Homepage', () => {
  beforeEach(() => {
    cy.visit('/');
  });

  it('should display the main heading', () => {
    cy.get('main h1').should('contain', 'Critter Canteen');
  });

  it('should describe the feeder and shelter', () => {
    cy.get('main p').should(
      'contain',
      'Crows eat from an automated feeder. A heated shelter stays open for whoever else stops by.'
    );
  });

  it('should link to Feeder Cam', () => {
    cy.get('main a').contains('Feeder').should('have.attr', 'href', '/feeder');
  });

  it('should link to Shelter Cam', () => {
    cy.get('main a')
      .contains('Shelter Cam')
      .should('have.attr', 'href', '/porch');
  });
});

describe('Feeder Cam', () => {
  it('loads the feeder page', () => {
    cy.visit('/feeder');
    cy.get('main h1').should('contain', 'Feeder Cam');
    // The status light's button appears once the first status check settles.
    cy.get('main button[aria-describedby]', { timeout: 20000 }).should('exist');
  });
});

describe('Shelter Cam', () => {
  it('loads the porch page', () => {
    cy.visit('/porch');
    cy.get('main h1').should('contain', 'Shelter Cam');
  });
});

describe('About page', () => {
  beforeEach(() => {
    cy.visit('/about');
  });

  it('should display the about heading', () => {
    cy.get('main h1').should(
      'contain',
      'Wildlife care, engineered end to end.'
    );
  });

  it('should link back home', () => {
    cy.get('main a').contains('Back to Home').should('have.attr', 'href', '/');
  });
});
