#include "DepthLogAgent.h"

#include "Simulation.h"
#include "ExchangeAgentMessagePayloads.h"

DepthLogAgent::DepthLogAgent(const Simulation* simulation)
	: Agent(simulation), m_outputFile(), m_depth(10), m_aggregationPeriod(1000) { }

DepthLogAgent::DepthLogAgent(const Simulation* simulation, const std::string& name)
	: Agent(simulation, name), m_outputFile(), m_depth(10), m_aggregationPeriod(1000) { }

void DepthLogAgent::receiveMessage(const MessagePtr& messagePtr) {
	const Timestamp currentTimestamp = simulation()->currentTimestamp();

	if (messagePtr->type == "EVENT_SIMULATION_START") {
		Timestamp nextAggregation = computeNextAggregation(currentTimestamp);
		simulation()->dispatchMessage(currentTimestamp, nextAggregation - currentTimestamp, name(), name(), "WAKEUP_FOR_AGGREGATION", std::make_shared<EmptyPayload>());
	} else if (messagePtr->type == "WAKEUP_FOR_AGGREGATION") {
		simulation()->dispatchMessage(currentTimestamp, 0, name(), m_exchange, "RETRIEVE_BOOK_BID", std::make_shared<RetrieveBookPayload>(m_depth));
		simulation()->dispatchMessage(currentTimestamp, 0, name(), m_exchange, "RETRIEVE_BOOK_ASK", std::make_shared<RetrieveBookPayload>(m_depth));

		Timestamp nextAggregation = computeNextAggregation(currentTimestamp);
		simulation()->dispatchMessage(currentTimestamp, nextAggregation - currentTimestamp, name(), name(), "WAKEUP_FOR_AGGREGATION", std::make_shared<EmptyPayload>());
	} else if (messagePtr->type == "RESPONSE_RETRIEVE_BOOK_BID") {
		logData("BID", std::dynamic_pointer_cast<RetrieveBookResponsePayload>(messagePtr->payload));
	} else if (messagePtr->type == "RESPONSE_RETRIEVE_BOOK_ASK") {
		logData("ASK", std::dynamic_pointer_cast<RetrieveBookResponsePayload>(messagePtr->payload));
	}
}

Timestamp DepthLogAgent::computeNextAggregation(Timestamp current) const {
	Timestamp nextAggregation;
	Timestamp nextAggregationDelta = current % m_aggregationPeriod;
	if (nextAggregationDelta == 0) {
		nextAggregation = current + m_aggregationPeriod;
	} else {
		nextAggregation = current + m_aggregationPeriod - nextAggregationDelta;
	}

	return nextAggregation;
}

void DepthLogAgent::logData(const std::string& side, std::shared_ptr<RetrieveBookResponsePayload> bookData) {
	for (const TickContainer& tickContainer : bookData->tickContainers) {
		m_outputFile << std::to_string(bookData->time) << "," << side << "," << tickContainer.price().toCentString() << "," << std::to_string(tickContainer.volume()) << std::endl;
	}
}

#include "ParameterStorage.h"

void DepthLogAgent::configure(const pugi::xml_node& node, const std::string& configurationPath) {
	Agent::configure(node, configurationPath);

	pugi::xml_attribute att;
	if (!(att = node.attribute("exchange")).empty()) {
		m_exchange = simulation()->parameters().processString(att.as_string());
	}

	if (!(att = node.attribute("outputFile")).empty()) {
		m_outputFile.open(simulation()->parameters().processString(att.as_string()));
	}

	if (!(att = node.attribute("depth")).empty()) {
		m_depth = att.as_uint();
	}

	if (!(att = node.attribute("aggregationPeriod")).empty() && att.as_ullong() > 0) {
		m_aggregationPeriod = att.as_ullong();
	}
}
